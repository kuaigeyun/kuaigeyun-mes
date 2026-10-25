/**
 * 旧 ISO 条款页已迁至 clause-management；本文件仅重定向，禁止再扩业务。
 */
import { Navigate } from 'react-router-dom';

export default function IsoClausesRedirectPage() {
  return <Navigate to="/apps/kuaizhizao/quality-management/clause-management" replace />;
}
