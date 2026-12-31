/** The tables behind `geo.ts`: countries, states and the cities where technical jobs are. */

/** ISO 3166-1 alpha-2, and XK. Written out: `Intl` also answers for codes that no longer exist. */
export const ISO_CODES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR " +
  "BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ " +
  "EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW " +
  "GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY " +
  "KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV " +
  "MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY " +
  "QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG " +
  "TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA " +
  "ZM ZW"
).split(" ");

/** The languages whose country names are read besides English. */
export const NAME_LANGUAGES = "en de fr es pt it nl sv da nb fi pl ja zh ko".split(" ");

/**
 * Names `Intl` does not give. "Jersey" and "Georgia" are left out on purpose: New Jersey is longer
 * and wins, and Georgia is both a country and a state (see `geo.ts`).
 */
export const COUNTRY_ALIASES: Record<string, string> = {
  AE: "uae|u.a.e|emirates",
  BA: "bosnia",
  CI: "ivory coast",
  CN: "mainland china|prc",
  CZ: "czech republic",
  GB: "united kingdom|great britain|britain|england|scotland|wales|northern ireland|gbr",
  HK: "hong kong|hongkong",
  IN: "bharat",
  KR: "south korea|korea|republic of korea",
  MM: "burma|myanmar",
  MO: "macau|macao",
  NL: "holland|the netherlands",
  PS: "palestine",
  RU: "russia|russian federation",
  TR: "turkey|turkiye",
  TW: "taiwan",
  US: "united states|united states of america|usa|u.s.a",
  VN: "vietnam|viet nam",
};

/** Capitals only: the three-letter codes some boards write. */
export const ALPHA3: Record<string, string> = {
  USA: "US",
  GBR: "GB",
  CAN: "CA",
  IND: "IN",
  AUS: "AU",
  DEU: "DE",
  FRA: "FR",
  ESP: "ES",
  NLD: "NL",
  IRL: "IE",
  POL: "PL",
  SGP: "SG",
  JPN: "JP",
  KOR: "KR",
  BRA: "BR",
  MEX: "MX",
  ISR: "IL",
  SWE: "SE",
  CHE: "CH",
  UAE: "AE",
  CRI: "CR",
  KSA: "SA",
};

/**
 * Two letters standing alone that can only mean the country. Codes that are also a US state or a
 * Canadian province (CA, DE, IN, IL, CO, ...) or an English word or abbreviation (IT, NO) are not
 * here: alone they say nothing.
 */
export const LONE_CODES = new Set(
  "US GB FR ES SE JP SG PL PT IE CH DK FI NL AU NZ BR MX KR HK TW".split(" "),
);

const list = (entries: string) =>
  Object.fromEntries(entries.split("|").map((entry) => entry.split("=") as [string, string]));

export const US_STATES = list(
  "AL=Alabama|AK=Alaska|AZ=Arizona|AR=Arkansas|CA=California|CO=Colorado|CT=Connecticut|" +
    "DE=Delaware|FL=Florida|GA=Georgia|HI=Hawaii|ID=Idaho|IL=Illinois|IN=Indiana|IA=Iowa|" +
    "KS=Kansas|KY=Kentucky|LA=Louisiana|ME=Maine|MD=Maryland|MA=Massachusetts|MI=Michigan|" +
    "MN=Minnesota|MS=Mississippi|MO=Missouri|MT=Montana|NE=Nebraska|NV=Nevada|NH=New Hampshire|" +
    "NJ=New Jersey|NM=New Mexico|NY=New York|NC=North Carolina|ND=North Dakota|OH=Ohio|" +
    "OK=Oklahoma|OR=Oregon|PA=Pennsylvania|RI=Rhode Island|SC=South Carolina|SD=South Dakota|" +
    "TN=Tennessee|TX=Texas|UT=Utah|VT=Vermont|VA=Virginia|WA=Washington|WV=West Virginia|" +
    "WI=Wisconsin|WY=Wyoming|DC=District of Columbia",
);
export const CA_PROVINCES = list(
  "AB=Alberta|BC=British Columbia|MB=Manitoba|NB=New Brunswick|NL=Newfoundland and Labrador|" +
    "NS=Nova Scotia|ON=Ontario|PE=Prince Edward Island|QC=Quebec|SK=Saskatchewan",
);
export const AU_STATES = list(
  "NSW=New South Wales|VIC=Victoria|QLD=Queensland|SA=South Australia|WA=Western Australia|" +
    "TAS=Tasmania|ACT=Australian Capital Territory",
);
export const IN_STATES = (
  "Andhra Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|" +
  "Karnataka|Kerala|Madhya Pradesh|Maharashtra|Odisha|Rajasthan|Tamil Nadu|Telangana|" +
  "Uttar Pradesh|Uttarakhand|West Bengal"
).split("|");

/** State and region names elsewhere that boards write after a city. */
export const OTHER_STATES: Record<string, string> = {
  DE: "Bavaria|Bayern|Hessen|Hesse|Saxony|Baden-Württemberg|North Rhine-Westphalia",
  ES: "Catalonia|Cataluña|Catalunya|Andalusia|Comunidad de Madrid",
  AE: "Abu Dhabi Emirate",
  CN: "Guangdong|Zhejiang|Jiangsu",
  BR: "Sao Paulo State",
  MX: "Jalisco|Nuevo León|Nuevo Leon",
  CH: "Canton of Zurich|Vaud",
  PH: "Metro Manila",
  US: "New England",
  IL: "Center District|Central District|Tel Aviv District|Haifa District|Jerusalem District",
};

/**
 * Cities per country: `Name` or `Name=alias=alias`. The first name is the one stored. A city that
 * two countries commonly share is not here but in `SHARED_CITIES`.
 */
export const CITIES: Record<string, string> = {
  US:
    "New York=New York City=NYC=Manhattan=Brooklyn|San Francisco=SF=San Francisco Bay Area=" +
    "SF Bay Area=Bay Area=Silicon Valley|Los Angeles|Seattle|Austin|Boston|Chicago|Denver|Atlanta|" +
    "Dallas=Dallas-Fort Worth=DFW|Houston|Miami|Washington D.C.=Washington DC=Washington, DC|" +
    "San Diego|Portland|Phoenix|Philadelphia|Pittsburgh|Minneapolis|Detroit|Salt Lake City|" +
    "Nashville|Raleigh|Charlotte|Boulder|Palo Alto|Mountain View|Menlo Park|Sunnyvale|Santa Clara|" +
    "San Mateo|Redwood City|Cupertino|Foster City|South San Francisco|Oakland|Berkeley|Fremont|" +
    "Irvine|Santa Monica|Culver City|El Segundo|Costa Mesa|Long Beach|Sacramento|Bellevue|Redmond|" +
    "Kirkland|Alpharetta|Wenatchee|Tysons|Arlington|Reston|McLean|Herndon|Baltimore|Tampa|Orlando|Jacksonville|St. Louis=" +
    "Saint Louis|Kansas City|Columbus|Cincinnati|Cleveland|Indianapolis|Milwaukee|Madison|" +
    "Ann Arbor|Provo|Lehi|Draper|Las Vegas|Reno|Albuquerque|Tucson|San Antonio|Fort Worth|Plano|" +
    "Huntsville|Colorado Springs|Fort Collins|Chapel Hill|Research Triangle Park|Somerville|" +
    "Waltham|Burlington=Burlington MA|Stamford|Jersey City|Hoboken|Princeton|Buffalo|Rochester|" +
    "Omaha|Des Moines|Boise|Honolulu|Anchorage|New Orleans|Louisville|Memphis|Oklahoma City|" +
    "Hawthorne|Torrance|Pasadena|Emeryville|San Bruno|Los Altos|Campbell|Milpitas|Livermore|" +
    "Scottsdale|Tempe|Chandler|Quantico|Fort Meade|Aberdeen Proving Ground|Lexington",
  CA:
    "Toronto|Vancouver|Montreal=Montréal|Ottawa|Calgary|Edmonton|Winnipeg|Quebec City|Halifax|" +
    "Kitchener|Mississauga|Markham|Burnaby|Kitchener-Waterloo=Kitchener Waterloo",
  MX: "Mexico City=Ciudad de México=Ciudad de Mexico=CDMX|Guadalajara|Monterrey|Querétaro=Queretaro|Tijuana",
  GB:
    "London=Greater London|Manchester|Edinburgh|Glasgow|Bristol|Cardiff|Belfast|Leeds|Liverpool|Sheffield|" +
    "Newcastle=Newcastle upon Tyne|Nottingham|Leicester|Brighton|Oxford|Southampton|Coventry|" +
    "Guildford|Milton Keynes|Aberdeen|Dundee|Swansea|Farnborough|Basingstoke|Slough",
  IE: "Dublin|Galway|Limerick",
  DE:
    "Berlin|Munich=München=Muenchen|Hamburg|Cologne=Köln=Koeln|Frankfurt=Frankfurt am Main|" +
    "Stuttgart|Düsseldorf=Dusseldorf=Duesseldorf|Leipzig|Dresden|Nuremberg=Nürnberg|Hanover=Hannover|" +
    "Karlsruhe|Bonn|Bremen|Essen|Dortmund|Aachen|Heidelberg|Darmstadt|Mannheim|Freiburg|Potsdam|" +
    "Erlangen|Ulm|Jena|Walldorf|Unterföhring|Ottobrunn|Bochum",
  FR:
    "Paris|Lyon|Marseille|Toulouse|Nantes|Bordeaux|Lille|Nice|Grenoble|Rennes|Strasbourg|" +
    "Montpellier|Sophia Antipolis=Sophia-Antipolis|Aix-en-Provence|Boulogne-Billancourt|Rouen|Orléans=Orleans|Amiens",
  ES: "Madrid|Barcelona|Málaga=Malaga|Seville=Sevilla|Bilbao|Valencia|Zaragoza|Alicante|Las Palmas|Palma de Mallorca",
  PT: "Lisbon=Lisboa|Porto|Braga|Coimbra|Aveiro",
  IT: "Milan=Milano|Rome=Roma|Turin=Torino|Bologna|Florence=Firenze|Naples=Napoli|Pisa|Padua=Padova",
  NL: "Amsterdam|Rotterdam|Utrecht|The Hague=Den Haag|Eindhoven|Delft|Groningen|Hilversum|Amersfoort",
  BE: "Brussels=Bruxelles=Brussel|Antwerp=Antwerpen|Ghent=Gent|Leuven",
  CH: "Zurich=Zürich=Zuerich|Geneva=Genève=Geneve|Lausanne|Basel|Bern|Lugano|Zug|Winterthur",
  AT: "Vienna=Wien|Graz|Linz|Salzburg|Innsbruck",
  SE:
    "Stockholm|Gothenburg=Göteborg=Goteborg|Malmö=Malmo|Uppsala|Linköping=Linkoping|Lund|" +
    "Västerås|Örebro|Umeå|Luleå|Jönköping|Solna|Sundbyberg|Helsingborg|Norrköping|Karlskrona",
  NO: "Oslo|Bergen|Trondheim|Stavanger",
  DK: "Copenhagen=København=Kobenhavn|Aarhus|Odense|Aalborg",
  FI: "Helsinki|Espoo|Tampere|Turku|Oulu",
  IS: "Reykjavik=Reykjavík",
  PL: "Warsaw=Warszawa|Krakow=Kraków=Cracow|Wroclaw=Wrocław|Gdansk=Gdańsk|Poznan=Poznań|Lodz=Łódź|Katowice|Gdynia|Lublin|Szczecin|Bialystok=Białystok",
  CZ: "Prague=Praha|Brno|Ostrava",
  SK: "Bratislava|Košice=Kosice",
  HU: "Budapest|Debrecen|Szeged|Biatorbagy=Biatorbágy",
  RO: "Bucharest=București=Bucuresti|Cluj=Cluj-Napoca|Iasi=Iași|Timisoara=Timișoara|Brasov=Brașov",
  BG: "Sofia|Plovdiv|Varna",
  GR: "Athens|Thessaloniki",
  HR: "Zagreb",
  SI: "Ljubljana",
  RS: "Belgrade=Beograd|Novi Sad",
  EE: "Tallinn|Tartu",
  LV: "Riga",
  LT: "Vilnius|Kaunas",
  UA: "Kyiv=Kiev|Lviv|Kharkiv=Karkiv",
  BY: "Minsk",
  CY: "Limassol|Nicosia",
  MT: "Valletta|Sliema",
  RU: "Moscow|Saint Petersburg",
  TR: "Istanbul=İstanbul|Ankara|Izmir=İzmir",
  IL: "Tel Aviv=Tel Aviv-Yafo=Tel-Aviv|Jerusalem|Haifa|Herzliya|Ramat Gan|Petah Tikva|Netanya|Yokneam|Raanana=Ra'anana|Beer Sheva",
  AE: "Dubai|Abu Dhabi|Sharjah",
  SA: "Riyadh|Jeddah|King Abdullah Economic City|Dammam",
  MD: "Chisinau=Chişinău",
  MK: "Skopje",
  QA: "Doha",
  JO: "Amman",
  LB: "Beirut",
  EG: "Cairo",
  MA: "Casablanca|Rabat",
  TN: "Tunis",
  NG: "Lagos|Abuja",
  KE: "Nairobi",
  GH: "Accra",
  ZA: "Cape Town|Johannesburg|Pretoria|Durban",
  RW: "Kigali",
  SN: "Dakar",
  IN:
    "Bengaluru=Bangalore=Bangaluru|Hyderabad|Mumbai=Bombay|Pune|Chennai|Gurugram=Gurgaon|Noida|" +
    "New Delhi=Delhi=Delhi NCR=NCR|Kolkata|Ahmedabad|Jaipur|Indore|Kochi=Cochin|Coimbatore|" +
    "Chandigarh|Thiruvananthapuram=Trivandrum|Mysuru=Mysore|Nagpur|Vadodara|Surat|Lucknow|" +
    "Bhubaneswar|Visakhapatnam|Mohali",
  PK: "Karachi|Lahore|Islamabad",
  BD: "Dhaka",
  LK: "Colombo",
  NP: "Kathmandu",
  CN: "Beijing=北京|Shanghai=上海|Shenzhen=深圳|Guangzhou=广州|Hangzhou=杭州|Chengdu=成都|Nanjing|Suzhou|Xi'an=Xian|Wuhan|Tianjin|Dalian|Dongguan",
  TW: "Taipei=台北=臺北|Hsinchu=新竹|Taichung|Kaohsiung",
  JP: "Tokyo=東京|Osaka=大阪|Kyoto=京都|Yokohama=横浜|Fukuoka=福岡|Nagoya=名古屋|Sapporo|Sendai|Kobe|Shibuya|Minato-ku|Roppongi",
  KR: "Seoul=서울|Pangyo=판교|Busan=부산|Seongnam",
  SG: "",
  MY: "Kuala Lumpur|Penang|Johor Bahru|Petaling Jaya|Cyberjaya",
  ID: "Jakarta|South Jakarta|Bandung|Surabaya|Yogyakarta|Tangerang|Bali",
  TH: "Bangkok|Chiang Mai|Chonburi",
  VN: "Ho Chi Minh City=Ho Chi Minh=HCMC=Saigon|Hanoi=Ha Noi|Da Nang=Danang",
  PH: "Manila|Makati|Taguig|Cebu|Cebu City|Quezon City|Pasig|BGC",
  KH: "Phnom Penh",
  AU: "Sydney|Melbourne|Brisbane|Perth|Adelaide|Canberra|Hobart|Gold Coast",
  NZ: "Auckland|Wellington|Christchurch",
  BR: "São Paulo=Sao Paulo|Rio de Janeiro|Belo Horizonte|Florianópolis=Florianopolis|Curitiba|Porto Alegre|Recife|Campinas|Brasília=Brasilia",
  AR: "Buenos Aires|Rosario",
  CL: "Santiago|Santiago de Chile",
  CO: "Bogotá=Bogota|Medellín=Medellin|Cali",
  PE: "Lima",
  UY: "Montevideo",
  CR: "Heredia",
  EC: "Quito|Guayaquil",
  GT: "Guatemala City",
  KZ: "Almaty|Astana",
  AM: "Yerevan",
  UZ: "Tashkent",
  GE: "Tbilisi|Batumi",
  AZ: "Baku",
};

/** Common in two countries: it counts only beside a state or a country. */
export const SHARED_CITIES = [
  "Cambridge",
  "Birmingham",
  "San Jose=San José",
  "Waterloo",
  "Richmond",
  "Kingston",
  "Victoria",
  "Hamilton",
  "Windsor",
  "Durham",
  "Toledo",
  "Alexandria",
  "Córdoba=Cordoba",
  "Mérida=Merida",
  "Santa Cruz",
  "Georgetown",
  "Newport",
  "Reading",
  "Wellington Point",
];

/** A city of `CITIES` that also exists elsewhere: a stated country or state there wins. */
export const NAMESAKES: Record<string, string> = {
  London: "CA US",
  Paris: "US",
  Berlin: "US",
  Dublin: "US",
  Manchester: "US",
  Melbourne: "US",
  Perth: "GB",
  Vancouver: "US",
  Athens: "US",
  Valencia: "US VE",
  Lima: "US",
  Naples: "US",
  Florence: "US",
  Rome: "US",
  Milan: "US",
  Vienna: "US",
  Moscow: "US",
  Warsaw: "US",
  Lexington: "US",
  Oxford: "US",
  Bristol: "US",
  Glasgow: "US",
  Hyderabad: "PK",
  Santiago: "ES DO",
  Portland: "GB",
  Barcelona: "VE",
  Madrid: "US",
  Hamburg: "US",
  Geneva: "US",
  Alexandria: "EG US",
  Halifax: "GB",
  Kitchener: "AU",
  Wellington: "US",
  Lebanon: "US",
};

/** Names of parts of the world. Several areas: the ad is open to each. */
export const AREA_NAMES: Record<string, string> = {
  "north-america": "north america|northern america|namer|us/canada",
  europe:
    "europe|european union|eu|eea|emea|dach|nordics|nordic|benelux|cee|central europe|" +
    "eastern europe|western europe|southern europe|northern europe|iberia|baltics|balkans|" +
    "scandinavia|cet",
  "asia-pacific":
    "apac|asia pacific|asia-pacific|japac|apj|asia|southeast asia|south east asia|south asia|" +
    "east asia|anz|oceania",
  elsewhere:
    "latam|latin america|south america|central america|caribbean|middle east|africa|mena|mea|" +
    "gcc|sub-saharan africa",
  "north-america elsewhere": "americas|amer|the americas",
};
