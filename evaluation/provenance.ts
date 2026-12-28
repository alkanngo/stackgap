/** How the reference was made. Written into every result file beside the figures. */
export const PROVENANCE = {
  labelledBy: "AI",
  labellers: "two instances of the same AI model, working blind, and an adjudicator",
  caveats: [
    "The reference labels are AI-made. No person has checked them.",
    "Both labellers are instances of the same AI model, so their agreement overstates how reliable the labels are.",
    "An earlier sample was a development round: the extractor was tuned on it. These figures come from a fresh sample without its ads.",
  ],
} as const;
