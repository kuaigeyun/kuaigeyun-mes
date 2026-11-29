export const MAINTENANCE_REMINDER_LIST_PATH =
  '/apps/kuaizhizao/equipment-management/maintenance-reminders';

export const maintenanceReminderHandlePath = (uuid: string) =>
  `${MAINTENANCE_REMINDER_LIST_PATH}/${encodeURIComponent(uuid)}/handle`;