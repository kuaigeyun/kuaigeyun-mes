export const MEASURING_INSTRUMENT_CALIBRATION_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/measuring-instruments/calibrations';

export const measuringInstrumentCalibrationCreatePath = () =>
  `${MEASURING_INSTRUMENT_CALIBRATION_LIST_PATH}/new`;

export const measuringInstrumentCalibrationEditPath = (calibUuid: string) =>
  `${MEASURING_INSTRUMENT_CALIBRATION_LIST_PATH}/${encodeURIComponent(calibUuid)}/edit`;