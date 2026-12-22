// test-workbench_change - new file
/** TestLLM LLM adapter backed by the shared pi-ai OpenAI-compatible implementation. */
import { LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  PreparedAdapterCall,
  StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'
import type { PiAiAdapterOptions, ResolvedPiAiProviderProfile } from '@deepseek-ai/dsh-llm-pi-ai'

/**
 * One provider route whose model catalog and credential update together as the
 * signed-in enterprise TestAgent user changes.
 */
export class TestLlmAdapter extends LlmAdapter {
  private profiles: ReadonlyMap<string, ResolvedPiAiProviderProfile> = new Map()
  private apiKey: string | undefined
  private readonly inner: PiAiAdapter

  /**
   * @param provider - route key owned by this adapter.
   * @param displayName - provider name shown by selectors.
   * @param auth - credential and ambient-auth seams passed to pi-ai.
   */
  constructor(
    private readonly provider: string,
    private readonly displayName: string,
    auth: PiAiAdapterOptions['auth'],
  ) {
    super()
    this.inner = new PiAiAdapter({
      profiles: () => this.profiles,
      resolveApiKey: () => Promise.resolve(this.apiKey),
      auth,
    })
  }

  /**
   * Install the latest resolved catalog and bearer key.
   * @param profile - resolved TestLLM route profile.
   * @param apiKey - bearer key used for model requests.
   */
  install(profile: ResolvedPiAiProviderProfile, apiKey: string): void {
    this.apiKey = apiKey
    this.profiles = new Map([[profile.provider, profile]])
  }

  /**
   * Drop the advertised catalog and key, as on sign-out.
   * @returns whether a catalog was previously installed.
   */
  clear(): boolean {
    if (this.profiles.size === 0) return false
    this.profiles = new Map()
    this.apiKey = undefined
    return true
  }

  /**
   * Report whether a signed-in catalog is installed for this route.
   * @returns whether a catalog is currently installed.
   */
  hasModels(): boolean {
    return this.profiles.size > 0
  }

  override providerInfo(_provider: string): LlmProviderInfo {
    return { id: this.provider, name: this.displayName }
  }

  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return this.hasModels() ? this.inner.listModels(provider) : Promise.resolve([])
  }

  override resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfo> {
    if (!this.hasModels()) {
      return Promise.resolve({ provider, id: model, name: model, inputModalities: ['text'] })
    }
    return this.inner.resolveModel(provider, model, signal)
  }

  override prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedAdapterCall> {
    if (!this.hasModels()) {
      return Promise.reject(new LlmError(
        'Sign in with TestAgent to use the TestLLM provider.',
        'MISSING_CREDENTIAL',
      ))
    }
    return this.inner.prepareCall(provider, model, signal)
  }

  override async* stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (!this.hasModels()) {
      throw new LlmError('Sign in with TestAgent to use the TestLLM provider.', 'MISSING_CREDENTIAL')
    }
    yield* this.inner.stream(options)
  }
}
