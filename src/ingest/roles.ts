/**
 * The role rule for company boards (Platsbanken is already limited to Data/IT by its API).
 * A role is technical when its title names a technical job, or when it sits in a technical
 * department and the title is a level such as "Staff" or "Manager". Commercial, people, legal,
 * finance, design and product-management titles are excluded first, whatever the department,
 * and so are the engineering trades that build things other than computing.
 */
const NOT_TECH =
  /account (?:executive|manager|director)|(?<!pre[- ]?)\bsales\b(?! (?:engineer|analytics))|marketing|recruit|talent|\bpeople\b|human resources|legal|counsel|financ|accountant|accounting|payroll|procurement|designer|product manag|program manag|project manag|customer success|business (?:develop(?:ment|er)|operations)|physical (?:security|safety)|loss prevention|pharmacy|compounding|\b(?:ux|user(?: experience)?) research|물리 ?보안|partner(?:ship)? manag|partnerships|\bwriter\b|advocate|\bevents?\b|communications|content|revenue|\bbdr\b|\bsdr\b|executive assistant|office manager|chief of staff|policy|go-to-market|\bgtm\b|compliance manager|deal desk/i;

/**
 * A job named outright. Its subject then says nothing against it: a "Software Engineer, Financial
 * Platform" or a "Data Engineer, Marketing" writes software, whatever it is for.
 */
const NAMED_JOB =
  /\b(?:software|data|back-?end|front-?end|full[- ]?stack|site reliability|machine learning|analytics|platform|security|solutions) (?:engineer|developer|scientist)\b/i;
/** Unless the title is about another job: "Recruiter for Software Engineers". */
const OTHER_JOB =
  /recruit|sourcer|product manag|program manag|project manag|\bproduct marketing\b|designer|\bwriter\b|advocate|account (?:executive|manager)/i;

const TECH_TITLE =
  /engineer|developer|software|\bswe\b|programmer|architect|devops|\bsre\b|reliability|data (?:scientist|analyst|platform|lead)|analytics|machine learning|\bml\b|\bai (?:research|scientist)|research(?:er| scientist)|scientist|security|\bqa\b|quality assurance|\btester\b|infrastructure|front-?end|back-?end|full[- ]?stack|\bios\b|android|\bcloud\b|network|system(?:s)? admin|database|\bdba\b|\bit (?:support|engineer|admin|operations|specialist|manager)|tech(?:nical)? lead|\bcto\b|technical support|support engineer|member of technical staff/i;

/** The same jobs as the boards write them in other languages. */
const TECH_TITLE_ELSEWHERE =
  /(?:software|web|back-?end|front-?end|full[- ]?stack|java|php|\.net|app)[- ]?entwickler|développeur|programista|programador|desarrollador|desenvolvedor|(?:engenheir[oa]|ingenier[oa]) (?:de )?(?:software|dados|datos)|(?:system|mjukvaru|fullstack|backend|frontend)utvecklare|(?:ソフトウェア|データ|機械学習|システム|フロントエンド|バックエンド|組み?込み|品質|サポート|ai|mlops).{0,30}エンジニア|(?:服务端|後端|后端|前端|软件|軟體|开发|開發)[^,]{0,12}工程[师師]|소프트웨어.{0,12}(?:개발|엔지니어)|(?:백엔드|프론트엔드|데이터) ?(?:개발자|엔지니어)/i;

/** Engineers of machines, buildings and production lines. */
const OTHER_TRADE =
  /\b(?:mechanical|electrical|manufacturing|civil|structur(?:al|es?)|thermal|propulsion|industrial|chemical|facilit(?:y|ies)|welding|hvac|process|maintenance|packaging|commissioning|mechatronics?|mechanisms|tooling|construction|restraints|trim and lighting)\b/i;
const COMPUTING =
  /software|firmware|embedded|\bdata\b(?! cent)|cloud|devops|\bai\b|machine learning|network|\bit\b|automation|platform/i;

const TECH_DEPARTMENT =
  /engineering|r&d|\bdata\b(?! cent)|security|infrastructure|technology|platform|research/i;
const LEVEL = /\b(?:staff|principal|lead|head|manager|director|intern|graduate)\b/i;

export function isTechRole(title: string, department: string): boolean {
  if (NAMED_JOB.test(title) && !OTHER_JOB.test(title)) return true;
  if (NOT_TECH.test(title) || /\bpharmacy\b/i.test(department)) return false;
  if (OTHER_TRADE.test(title) && !COMPUTING.test(title)) return false;
  if (TECH_TITLE.test(title) || TECH_TITLE_ELSEWHERE.test(title)) return true;
  return TECH_DEPARTMENT.test(department) && LEVEL.test(title);
}
