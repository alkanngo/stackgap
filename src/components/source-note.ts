/** What the ads are, said wherever a count could be read as a statement about the job market. */
export const SOURCE_NOTE =
  "Ads from company boards we chose and Sweden’s public job site, not every ad there is.";
/** For a phone's list of jobs, where the line under the selector has room for no more. */
export const SOURCE_NOTE_SHORT = "Not every ad: we chose the sources.";

/** The same, naming Sweden's job site only where the ads counted include some of its own. */
export const sourceNote = (publicSiteAds: boolean) =>
  publicSiteAds ? SOURCE_NOTE : "Ads from company boards we chose, not every ad there is.";
