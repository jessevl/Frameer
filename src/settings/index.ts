/**
 * @file index.ts
 * @description The settings kit (`@frameer/ui/settings`, in an app `@frameer/settings`): the parts every suite app's Settings is built from, so the same kind of setting looks and works the same everywhere. See docs/components.md, "Settings kit".
 * Used by: the suite apps' Settings.
 */
export { Group, GroupTitle, IconTile, Note, Row, Switch, type GroupProps, type RowProps } from './kit';
export { ChoiceRows, SegmentedRow, SelectRow, SliderRow, StatusRow, StepperRow, SwitchRow, TextRow, type Choice, type TextRowProps } from './rows';
export { DangerConfirm, DangerRow, DangerZone, type DangerConfirmProps } from './DangerZone';
export { Sparkline, StatBars, StatTile, StatTiles, StatsGroup, type SparklinePoint, type SparklineProps, type StatBar, type StatTileProps } from './stats';
export { AppearanceSettings, DensityCard, DensityCards, ThemeCards, type AppearanceSettingsProps, type DensityValue, type ThemeValue } from './appearance';
export { SettingsPageFrame, type SettingsPageFrameProps } from './page';
export { PhoneSettingsList, SettingsNav, SettingsSearchBox, type SettingsBadge, type SettingsNavProps } from './nav';
export { searchSettings, settingsLabels, visibleGroups, type SettingEntry, type SettingsGroupDef, type SettingsPageDef } from './model';
export { DANGER_BUTTON, FIELD, ROW_BUTTON, SAVE_BUTTON, createUnsavedText, noUnsavedText, type UnsavedTextBlocker, type UnsavedTextHook } from './classes';
