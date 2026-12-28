/**
 * The role rule for company boards (Platsbanken is already limited to Data/IT by its API).
 * A role is technical when its title names a technical job, or when it sits in a technical
 * department and the title is a level such as "Staff" or "Manager". Commercial, people, legal,
 * finance, design and product-management titles are excluded first, whatever the department.
 */
const NOT_TECH =
  /account (?:executive|manager|director)|\bsales\b(?! engineer)|marketing|recruit|talent|\bpeople\b|human resources|legal|counsel|financ|accountant|accounting|payroll|procurement|designer|product manag|program manag|project manag|customer success|business (?:development|operations)|partner(?:ship)? manag|partnerships|\bwriter\b|advocate|\bevents?\b|communications|content|revenue|\bbdr\b|\bsdr\b|executive assistant|office manager|policy|go-to-market|\bgtm\b|compliance manager|deal desk/i;

const TECH_TITLE =
  /engineer|developer|software|\bswe\b|programmer|architect|devops|\bsre\b|reliability|data (?:scientist|analyst|platform|lead)|analytics|machine learning|\bml\b|\bai (?:research|scientist)|research(?:er| scientist)|scientist|security|\bqa\b|quality assurance|\btester\b|infrastructure|front-?end|back-?end|full[- ]?stack|\bios\b|android|\bcloud\b|network|system(?:s)? admin|database|\bdba\b|\bit (?:support|engineer|admin|operations|specialist|manager)|tech(?:nical)? lead|\bcto\b|technical support|support engineer|member of technical staff/i;

const TECH_DEPARTMENT =
  /engineering|r&d|\bdata\b|security|infrastructure|technology|platform|research/i;
const LEVEL = /\b(?:staff|principal|lead|head|manager|director|intern|graduate)\b/i;

export function isTechRole(title: string, department: string): boolean {
  if (NOT_TECH.test(title)) return false;
  if (TECH_TITLE.test(title)) return true;
  return TECH_DEPARTMENT.test(department) && LEVEL.test(title);
}
