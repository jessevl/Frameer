/**
 * @file parts.ts
 * @description The shell parts, generic and configurable: the desktop frame (AppFrame, its pane and the side panel resizable through PaneSeparator), the rail, the docked bar, the floating pane, the side panel with its stage store, `PanelContent` and stack, the breadcrumb, the phone header (the docked phone bar), tab bar with its create button (`PhoneCreateButton`, `StageCreateButton`, `useStageCreate`) and view switch, the sync dot (`SyncDot`), the app switcher (`AppSwitcher`, `useSuiteApps`), the stage tools, the status line (`StageStatus`), the signed-out frame (`AuthShell`, `AuthArt`, `FormError`, `ServerStatusChip`) and its shared parts (`AuthBrand`, `AuthMarkTile`, `AuthEmailInput`, `KeepSignedIn`, `AuthHint`, `AuthLink`, `serverStatusLine`), and what they share (`usePane`, `stageScroll`). Sections, crumbs, pane contents, marks and sync objects stay in each app as props and slots; so do routes, the app's own stores and the coral rules. Re-exported by index.ts.
 * Used by: index.ts.
 */
export { Rail, RailLink, RAIL_ACTIVE, type RailProps, type RailSection } from './Rail';
export { RailFoot, type RailFootProps } from './RailFoot';
export { AppSwitcher, SuiteAppsList, type AppSwitcherProps, type SuiteAppsListProps } from './AppSwitcher';
export { SyncDot, type SyncDotProps, type SyncState } from './SyncDot';
export { parseSuiteApps, resetSuiteApps, useSuiteApps, type SuiteLink } from './suiteApps';
export { DockedBar, type DockedBarPanel, type DockedBarProps } from './DockedBar';
export { FloatingPane, type FloatingPaneProps } from './FloatingPane';
export { PaneSeparator, type PaneResize, type PaneSeparatorProps } from './PaneSeparator';
export { AppFrame, FRAME_CARD, FRAME_PANE_HEAD, FRAME_PANE_WIDTH, PaneHeading, type AppFrameProps, type PaneHeadingProps } from './AppFrame';
export { HOVER_CLOSE_MS, HOVER_OPEN_MS, paneMode, usePane, usePaneFromStore, type PaneStoreKeys, type PaneControls, type PaneHover, type PaneOptions, type PaneState } from './usePane';

export { PANEL_WIDTH, PANEL_OVERLAY_BELOW, PANEL_WIDTH_WIDE, PanelHeading, PanelSlide, SidePanel, SidePanelHeading, usePanelOverlay, usePanelWidth, type PanelHeadingProps, type SidePanelProps } from './SidePanel';
export { PanelContent, StageCrumb, type PanelContentProps } from './StageParts';
export { useStageStore, type StageCreate } from './stageStore';
export { PANEL_PARAM, panelSearch, parsePanelStack, poppedSearch, pushedSearch } from './panelStack';
export { usePanelStack, type PanelStack } from './usePanelStack';
export { StageStatus, StageStatusButton, type StageStatusProps } from './StageStatus';
export { AuthShell, AuthArt, FormError, ServerStatusChip, type AuthShellProps, type AuthArtProps, type AuthTile } from './AuthShell';
export { AuthBrand, AuthMarkTile, AuthEmailInput, KeepSignedIn, AuthHint, AuthLink, serverStatusLine, type ServerStatusInput } from './AuthParts';
export { STAGE_SCROLL, scrollStageToTop, stageScroll } from './stageScroll';

export { PillHeader, type Crumb, type CrumbContext, type PillHeaderProps } from './PillHeader';
export { BarTools, PanelToggle, groupTools, type BarToolsProps } from './BarTools';
export { StageToolsContext, StageToolsProvider, anchorOf, useRegisteredStageTools, useStageTools, useStageToolsRegistry, type StageToolsValue, type StageTool, type ToolAnchor, type ToolIcon } from './stageTools';

export { PhoneHeader, PhoneTool, type PhoneBack, type PhoneHeaderProps, type PhoneToolProps } from './PhoneHeader';
export { COLLAPSE_PX, collapseProgress, useLargeTitleScroll } from './largeTitle';
export { PhoneTabBar, type PhoneTab, type PhoneTabBarProps } from './PhoneTabBar';
export { PhoneCreateButton, StageCreateButton, useStageCreate, type PhoneCreateButtonProps } from './PhoneCreateButton';
export { PhoneViewSwitch } from './PhoneViewSwitch';
export { ContinueWithYard, ManagedByYard, LockedRow, type ContinueWithYardProps, type ManagedByYardProps, type LockedRowProps } from './ManagedParts';
export { RailAccount, RailAccountMenu, type RailAccountProps, type RailAccountMenuProps, type RailAccountPerson } from './RailAccount';
