// test-workbench_change - new file
/** Locale-owned copy of the enterprise TestAgent account surfaces. */

/** Dictionary namespace owned by the client plugin. */
export const NS = 'testAgentUser'

/** English copy and key source. */
export const en = {
  accountTitle: 'TestAgent account',
  menu: 'Account menu',
  settings: 'Settings',
  signedOut: 'Not signed in',
  userUnavailable: 'User information is unavailable.',
  name: 'Name',
  sapId: 'SAP ID',
  employeeId: 'Employee ID',
  userId: 'User ID',
  pathName: 'Organization',
  originPathId: 'Organization ID',
  openId: 'Open ID',
} as const

/** Locale key union owned by this plugin. */
export type TestAgentUserLocaleKey = keyof typeof en

/** Chinese copy. */
export const zh: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'TestAgent 账号',
  menu: '账号菜单',
  settings: '设置',
  signedOut: '未登录',
  userUnavailable: '暂无用户信息。',
  name: '姓名',
  sapId: 'SAP ID',
  employeeId: '工号',
  userId: '用户 ID',
  pathName: '组织路径',
  originPathId: '组织 ID',
  openId: 'Open ID',
}

/** Japanese copy. */
export const ja: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'TestAgent アカウント',
  menu: 'アカウントメニュー',
  settings: '設定',
  signedOut: '未ログイン',
  userUnavailable: 'ユーザー情報を取得できません。',
  name: '名前',
  sapId: 'SAP ID',
  employeeId: '社員番号',
  userId: 'ユーザー ID',
  pathName: '組織',
  originPathId: '組織 ID',
  openId: 'Open ID',
}

/** Spanish copy. */
export const es: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'Cuenta de TestAgent',
  menu: 'Menú de cuenta',
  settings: 'Configuración',
  signedOut: 'Sin iniciar sesión',
  userUnavailable: 'La información del usuario no está disponible.',
  name: 'Nombre',
  sapId: 'ID de SAP',
  employeeId: 'ID de empleado',
  userId: 'ID de usuario',
  pathName: 'Organización',
  originPathId: 'ID de organización',
  openId: 'Open ID',
}

/** French copy. */
export const fr: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'Compte TestAgent',
  menu: 'Menu du compte',
  settings: 'Paramètres',
  signedOut: 'Non connecté',
  userUnavailable: "Les informations de l'utilisateur ne sont pas disponibles.",
  name: 'Nom',
  sapId: 'ID SAP',
  employeeId: 'ID employé',
  userId: 'ID utilisateur',
  pathName: 'Organisation',
  originPathId: 'ID organisation',
  openId: 'Open ID',
}

/** German copy. */
export const de: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'TestAgent-Konto',
  menu: 'Kontomenü',
  settings: 'Einstellungen',
  signedOut: 'Nicht angemeldet',
  userUnavailable: 'Benutzerinformationen sind nicht verfügbar.',
  name: 'Name',
  sapId: 'SAP-ID',
  employeeId: 'Mitarbeiter-ID',
  userId: 'Benutzer-ID',
  pathName: 'Organisation',
  originPathId: 'Organisations-ID',
  openId: 'Open ID',
}

/** Russian copy. */
export const ru: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'Учетная запись TestAgent',
  menu: 'Меню учетной записи',
  settings: 'Настройки',
  signedOut: 'Вход не выполнен',
  userUnavailable: 'Информация о пользователе недоступна.',
  name: 'Имя',
  sapId: 'SAP ID',
  employeeId: 'ID сотрудника',
  userId: 'ID пользователя',
  pathName: 'Организация',
  originPathId: 'ID организации',
  openId: 'Open ID',
}

/** Portuguese copy. */
export const pt: Record<TestAgentUserLocaleKey, string> = {
  accountTitle: 'Conta TestAgent',
  menu: 'Menu da conta',
  settings: 'Configurações',
  signedOut: 'Não conectado',
  userUnavailable: 'As informações do usuário não estão disponíveis.',
  name: 'Nome',
  sapId: 'ID do SAP',
  employeeId: 'ID do funcionário',
  userId: 'ID do usuário',
  pathName: 'Organização',
  originPathId: 'ID da organização',
  openId: 'Open ID',
}
