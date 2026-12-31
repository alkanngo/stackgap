/**
 * Platsbanken names a sole trader by the person: "Surname, Firstname". No names of persons are
 * kept, so such an employer is stored under this label instead. The live set never merges two ads
 * of the label, since they may be two people.
 */
export const SOLE_TRADER = "Sole trader (name not kept)";

const PART = String.raw`(?:(?:von|van|de|der|af|la|le) )*\p{L}[\p{L}'’-]+`;
/** One or two surnames, a comma, one to three given names. */
const PERSON_FORM = new RegExp(
  `^${PART}(?: ${PART})?, ?${PART}(?: (?:${PART}|\\p{L}\\.)){0,2}$`,
  "iu",
);
/** Words of an organisation's name, which may be written in the same shape. */
const ORGANISATION =
  /(?<![\p{L}])(?:ab|aktiebolag|hb|kb|abp|asa|as|aps|oy|inc|ltd|llc|llp|plc|gmbh|bv|group|gruppen|holding|sweden|sverige|nordic|filial|konsult\p{L}*|consult\p{L}*|solutions?|systems?|data|tech\p{L}*|it|bank|byrå\p{L}*|service\p{L}*|förening\p{L}*|stiftelse\p{L}*|kommun|region|universitet\p{L}*|högskola\p{L}*|\p{L}*verket|\p{L}*institut\p{L}*|\p{L}*myndighet\p{L}*)(?![\p{L}])/iu;

export const isPersonName = (name: string): boolean =>
  PERSON_FORM.test(name.trim()) && !ORGANISATION.test(name);
