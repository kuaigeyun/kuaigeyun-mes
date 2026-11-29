export const TOOL_CALIBRATION_LIST_PATH = '/apps/kuaizhizao/equipment-management/tool-calibrations';

export const toolCalibrationCreatePath = () => `${TOOL_CALIBRATION_LIST_PATH}/new`;

export const toolCalibrationCreatePathWithTool = (toolId: number) => {
  const qs = new URLSearchParams();
  qs.set('tool_id', String(toolId));
  return `${toolCalibrationCreatePath()}?${qs.toString()}`;
};