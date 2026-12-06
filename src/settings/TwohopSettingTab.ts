import { App, PluginSettingTab, Setting } from "obsidian";
import TwohopLinksPlugin from "../main";
import { saveSettings } from ".";
import { SORT_ORDER_OPTIONS } from "./sortOptions";
import type { SortOrder } from "./sortOptions";

export interface TwohopPluginSettings {
  autoLoadTwoHopLinks: boolean;
  showForwardConnectedLinks: boolean;
  showBackwardConnectedLinks: boolean;
  showTwohopLinks: boolean;
  showNewLinks: boolean;
  showTagsLinks: boolean;
  showImage: boolean;
  excludePaths: string[];
  initialBoxCount: number;
  initialSectionCount: number;
  enableDuplicateRemoval: boolean;
  sortOrder: SortOrder;
  showTwoHopLinksInSeparatePane: boolean;
  excludeTags: string[];
  panePositionIsRight: boolean;
  showFullPathInLinkCards: boolean;
  includeBodyInCardSearch: boolean;
  refreshDebounceMs: number;
  frontmatterPropertyKeyAsTitle: string;
  popupTrigger: "mod" | "hover";
  popupCardsPosition: "above" | "below" | "auto";
  rankWeakDaily: boolean;
  rankDownFolders: string[];
  [key: string]: boolean | string | string[] | number | undefined;
}

export class TwohopSettingTab extends PluginSettingTab {
  plugin: TwohopLinksPlugin;

  constructor(app: App, plugin: TwohopLinksPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const containerEl = this.containerEl;

    containerEl.empty();

    this.createToggleSetting(
      "Show 2hop links in separate pane",
      "If true, the 2hop links is displayed in a separate pane.",
      "showTwoHopLinksInSeparatePane"
    );
    if (this.plugin.settings.showTwoHopLinksInSeparatePane) {
      this.createToggleSetting(
        "Show 2hop links on the right",
        "If true, the pane for 2hop links is displayed on the right, otherwise on the left.",
        "panePositionIsRight"
      );
    }
    this.createDropdownSetting(
      "Default sort order",
      "Used when a 2-hop links view is opened. The sort menu in the view changes only the current display temporarily.",
      "sortOrder",
      SORT_ORDER_OPTIONS
    );
    this.createToggleSetting(
      "Ranked: reduce weight of daily notes",
      "When using Ranked (PageRank) order, links from the Daily Notes folder pass on 25% weight and daily notes sort below regular notes.",
      "rankWeakDaily"
    );
    new Setting(containerEl)
      .setName("Ranked: folders to sort lower")
      .setDesc(
        "Comma-separated folders sorted lower in Ranked (PageRank) order (such as completed projects or archives)."
      )
      .addText((text) => {
        text.setValue((this.plugin.settings.rankDownFolders ?? []).join(", "));
        text.inputEl.addEventListener("blur", async (event) => {
          this.plugin.settings.rankDownFolders = (
            event.target as HTMLInputElement
          ).value
            .split(",")
            .map((folder) => folder.trim().replace(/\/+$/, ""))
            .filter(Boolean)
            .slice(0, 50);
          this.plugin.links.invalidateRankCache();
          await saveSettings(this.plugin);
          await this.plugin.updateTwoHopLinksView();
        });
      });
    this.createDropdownSetting(
      "Light preview trigger",
      "How the light preview with related cards opens over cards and note links (on devices with a mouse or trackpad).",
      "popupTrigger",
      { mod: "Cmd/Ctrl + hover", hover: "Hover only" }
    );
    this.createDropdownSetting(
      "Related cards in the light preview",
      "Where the related cards sit. Auto keeps the preview next to the pointer and puts the cards on the far side.",
      "popupCardsPosition",
      { above: "Above the preview", below: "Below the preview", auto: "Auto" }
    );
    this.createToggleSetting("Show Links", "", "showForwardConnectedLinks");
    this.createToggleSetting(
      "Include back links in Links",
      "If true, notes that link to the current note are listed in Links after the notes it links to.",
      "showBackwardConnectedLinks"
    );
    this.createToggleSetting("Show 2Hop Links", "", "showTwohopLinks");
    this.createToggleSetting("Show New Links", "", "showNewLinks");
    this.createToggleSetting("Show Tags Links", "", "showTagsLinks");
    this.createToggleSetting("Show Image in the 2hop Links", "", "showImage");
    this.createTextAreaSetting(
      "Exclude Paths",
      "List of file or folder paths to exclude, one per line.",
      "excludePaths",
      "path/to/file.md\npath/to/folder/"
    );
    this.createTextAreaSetting(
      "Exclude Tags",
      "List of tags to exclude, one per line.",
      "excludeTags",
      "tagNameToExclude\nparent/childTagToExclude\nparentTag/forAllSubtags/"
    );
    this.createTextSettingNum(
      "Initial Box Count",
      "Set the initial number of boxes to be displayed.",
      "initialBoxCount"
    );
    this.createTextSettingNum(
      "Initial Section Count",
      "Set the initial number of sections to be displayed.",
      "initialSectionCount"
    );
    this.createToggleSetting(
      "Enable Duplicate Removal",
      "If true, the Tags section omits notes already shown in Links or 2hop links.",
      "enableDuplicateRemoval"
    );
    this.createToggleSetting(
      "Auto Load 2hop Links",
      "Automatically load 2hop links when opening a note.",
      "autoLoadTwoHopLinks"
    );
    this.createToggleSetting(
      "Show full path in link cards",
      "If true, link cards display the full linked path. If false, they display only the file name.",
      "showFullPathInLinkCards"
    );
    this.createToggleSetting(
      "Include body text in card search",
      "If true, non-empty card searches can match the body text of candidate cards.",
      "includeBodyInCardSearch"
    );
    this.createTextSettingNum(
      "Tab switch calculation delay (ms)",
      "Wait before recalculating after tab changes. The default 200 ms reduces duplicate startup and tab-switch work; use 0 for immediate calculation.",
      "refreshDebounceMs"
    );
    this.createTextSettingStr(
      "Set frontmatter property key as title",
      "Set the property key of the frontmatter to be used as the title to be displayed.",
      "frontmatterPropertyKeyAsTitle"
    );
  }

  createToggleSetting(
    name: string,
    desc: string,
    key: keyof TwohopPluginSettings
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addToggle((toggle) => {
        toggle.setValue(!!this.plugin.settings[key]).onChange(async (value) => {
          this.plugin.settings[key] = value;
          if (key === "rankWeakDaily") {
            this.plugin.links.invalidateRankCache();
          }
          await saveSettings(this.plugin);
          this.plugin.updateTwoHopLinksView();
          if (key === "showTwoHopLinksInSeparatePane") {
            this.display();
          }
        });
      });
  }

  createDropdownSetting(
    name: string,
    desc: string,
    key: keyof TwohopPluginSettings,
    options: Record<string, string>
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addDropdown((dropdown) => {
        for (const optionKey in options) {
          dropdown.addOption(optionKey, options[optionKey]);
        }
        dropdown
          .setValue(this.plugin.settings[key] as string)
          .onChange(async (value) => {
            if (key === "sortOrder") {
              await this.plugin.setDefaultSortOrder(value);
              return;
            }
            this.plugin.settings[key] = value;
            await saveSettings(this.plugin);
            await this.plugin.updateTwoHopLinksView();
          });
      });
  }

  createTextAreaSetting(
    name: string,
    desc: string,
    key: keyof TwohopPluginSettings,
    placeholder: string
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addTextArea((textArea) => {
        textArea
          .setPlaceholder(placeholder)
          .setValue((this.plugin.settings[key] as string[]).join("\n"));
        textArea.inputEl.style.height = "150px";
        textArea.inputEl.addEventListener("blur", async (event) => {
          this.plugin.settings[key] = (event.target as HTMLInputElement).value
            .split("\n")
            .map((path) => path.trim());
          await saveSettings(this.plugin);
          await this.plugin.updateTwoHopLinksView();
        });
      });
  }

  createTextSettingNum(
    name: string,
    desc: string,
    key: keyof TwohopPluginSettings
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text.setValue((this.plugin.settings[key] as number).toString());
        text.inputEl.addEventListener("blur", async (event) => {
          const parsedValue = Number((event.target as HTMLInputElement).value);
          this.plugin.settings[key] =
            key === "refreshDebounceMs"
              ? Number.isFinite(parsedValue)
                ? Math.min(2000, Math.max(0, parsedValue))
                : 200
              : parsedValue;
          await saveSettings(this.plugin);
          await this.plugin.updateTwoHopLinksView();
        });
      });
  }

  createTextSettingStr(
    name: string,
    desc: string,
    key: keyof TwohopPluginSettings
  ): void {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(desc)
      .addText((text) => {
        text.setValue(this.plugin.settings[key] as string);
        text.inputEl.addEventListener("blur", async (event) => {
          this.plugin.settings[key] = (event.target as HTMLInputElement).value;
          await saveSettings(this.plugin);
          await this.plugin.updateTwoHopLinksView();
        });
      });
  }
}
