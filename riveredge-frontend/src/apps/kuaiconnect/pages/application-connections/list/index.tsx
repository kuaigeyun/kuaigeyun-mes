/**
 * 应用连接器列表真源在 system（路由 /system/application-connections）；
 * 本路径仅再导出，避免 kuaiconnect 与 system 双份漂移。
 */
export { default } from '../../../../../pages/system/application-connections/list';
