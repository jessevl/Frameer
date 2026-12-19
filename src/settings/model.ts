/**
 * @file model.ts
 * @description The shape of an app's Settings as data, and the pure parts every app shares: a page (`SettingsPageDef`: id, label, the one line it opens with, its neutral icon, and who else sees it), the groups of pages, a searchable setting (`SettingEntry`), the groups a viewer sees (`visibleGroups`), the labels by page, and the search behind the search box (every word must be in the setting's label, its page's name or its keywords). Light on purpose: an app's pane, breadcrumb and routes read it while the pages are a lazy chunk.
 * Used by: SettingsNav, PhoneSettingsList and the apps' settings sections.
 */
import type { LineName } from '@frameer/icons/LineIcon';

export interface SettingsPageDef<Id extends string = string> {
  id: Id;
  label: string;
  /** The line under the page's title: a few words, never a paragraph. */
  description: string;
  /** The page's neutral icon, in the pane, the phone's list and the page's header. */
  line: LineName;
  /** Who else sees the page: everyone signed in when absent. The app decides what the words mean. */
  only?: string;
}

export interface SettingsGroupDef<Id extends string = string> {
  title: string;
  sections: ReadonlyArray<SettingsPageDef<Id>>;
}

export interface SettingEntry<Id extends string = string> {
  section: Id;
  label: string;
  /** Extra words that should find the row ("dark" finds Theme). */
  keywords: string;
}

/** The groups with only the pages `visible` allows; a group left with none is left out. */
export function visibleGroups<Page extends SettingsPageDef>(groups: ReadonlyArray<{ title: string; sections: readonly Page[] }>, visible: (page: Page) => boolean = () => true): Array<{ title: string; sections: Page[] }> {
  return groups.map((group) => ({ title: group.title, sections: group.sections.filter(visible) })).filter((group) => group.sections.length > 0);
}

/** Every page's label by its id. */
export function settingsLabels<Id extends string>(groups: ReadonlyArray<SettingsGroupDef<Id>>): Record<Id, string> {
  return Object.fromEntries(groups.flatMap((group) => group.sections.map((page) => [page.id, page.label]))) as Record<Id, string>;
}

/** The entries matching every word of `query` in their label, page name or keywords; an empty query matches nothing. */
export function searchSettings<Id extends string>(query: string, sectionLabels: Record<Id, string>, entries: ReadonlyArray<SettingEntry<Id>>): Array<SettingEntry<Id>> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return entries.filter((entry) => {
    const haystack = `${entry.label} ${sectionLabels[entry.section]} ${entry.keywords}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
