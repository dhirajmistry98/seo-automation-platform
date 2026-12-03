/**
 * Country and language choices for research. A fixed list: no paid location provider is used.
 *
 * Each entry is `ISO code:ISO numeric code:languages`. The location code used by search data
 * providers for a whole country is 2000 + the ISO numeric code.
 */
const DATA = `
  AF:4:fa,ps AL:8:sq DZ:12:ar,fr AS:16:en AD:20:ca AO:24:pt AG:28:en AZ:31:az
  AR:32:es AU:36:en AT:40:de BS:44:en BH:48:ar,en BD:50:bn AM:51:hy BB:52:en
  BE:56:nl,fr BM:60:en BT:64:dz,en BO:68:es BA:70:bs,hr,sr BW:72:en BR:76:pt BZ:84:en,es
  SB:90:en BN:96:ms,en BG:100:bg MM:104:my BI:108:fr,en BY:112:be,ru KH:116:km,en CM:120:fr,en
  CA:124:en,fr CV:132:pt CF:140:fr LK:144:si,ta,en TD:148:fr,ar CL:152:es CN:156:zh CO:170:es
  KM:174:ar,fr CG:178:fr CD:180:fr CR:188:es HR:191:hr CU:192:es CY:196:el,en CZ:203:cs
  BJ:204:fr DK:208:da DM:212:en DO:214:es EC:218:es SV:222:es GQ:226:es,fr ET:231:am,en
  ER:232:ti,en EE:233:et FJ:242:en FI:246:fi,sv FR:250:fr GF:254:fr PF:258:fr DJ:262:fr,ar
  GA:266:fr GE:268:ka GM:270:en PS:275:ar DE:276:de GH:288:en GI:292:en KI:296:en
  GR:300:el GL:304:da GD:308:en GP:312:fr GU:316:en GT:320:es GN:324:fr GY:328:en
  HT:332:fr,ht HN:340:es HK:344:zh,en HU:348:hu IS:352:is IN:356:en,hi ID:360:id IR:364:fa
  IQ:368:ar,ku IE:372:en,ga IL:376:he IT:380:it CI:384:fr JM:388:en JP:392:ja KZ:398:kk,ru
  JO:400:ar,en KE:404:en KP:408:ko KR:410:ko KW:414:ar,en KG:417:ky,ru LA:418:lo LB:422:ar,fr,en
  LS:426:en LV:428:lv LR:430:en LY:434:ar LI:438:de LT:440:lt LU:442:fr,de MO:446:zh,pt
  MG:450:fr,mg MW:454:en MY:458:ms,en MV:462:dv,en ML:466:fr MT:470:en,mt MQ:474:fr MR:478:ar,fr
  MU:480:en,fr MX:484:es MC:492:fr MN:496:mn MD:498:ro ME:499:sr MA:504:ar,fr MZ:508:pt
  OM:512:ar,en NA:516:en NR:520:en NP:524:ne,en NL:528:nl CW:531:nl,en AW:533:nl NC:540:fr
  VU:548:en,fr NZ:554:en NI:558:es NE:562:fr NG:566:en NO:578:no FM:583:en MH:584:en
  PW:585:en PK:586:ur,en PA:591:es PG:598:en PY:600:es PE:604:es PH:608:en,tl PL:616:pl
  PT:620:pt GW:624:pt TL:626:pt PR:630:es,en QA:634:ar,en RE:638:fr RO:642:ro RU:643:ru
  RW:646:en,fr,rw KN:659:en LC:662:en VC:670:en SM:674:it ST:678:pt SA:682:ar SN:686:fr
  RS:688:sr SC:690:en,fr SL:694:en SG:702:en SK:703:sk VN:704:vi SI:705:sl SO:706:so,ar
  ZA:710:en,af ZW:716:en ES:724:es SS:728:en SD:729:ar,en SR:740:nl SZ:748:en SE:752:sv
  CH:756:de,fr SY:760:ar TJ:762:tg,ru TH:764:th TG:768:fr TO:776:en TT:780:en AE:784:ar,en
  TN:788:ar,fr TR:792:tr TM:795:tk,ru TV:798:en UG:800:en UA:804:uk,ru MK:807:mk EG:818:ar
  GB:826:en TZ:834:sw,en US:840:en,es BF:854:fr UY:858:es UZ:860:uz,ru VE:862:es WS:882:en
  YE:887:ar ZM:894:en
`;

/** Search Console identifies countries by three letters. Each entry is the two-letter code followed by the three-letter code. */
const ALPHA3 = new Map(`
  ADAND AEARE AFAFG AGATG ALALB AMARM AOAGO ARARG ASASM ATAUT AUAUS AWABW AZAZE BABIH
  BBBRB BDBGD BEBEL BFBFA BGBGR BHBHR BIBDI BJBEN BMBMU BNBRN BOBOL BRBRA BSBHS BTBTN
  BWBWA BYBLR BZBLZ CACAN CDCOD CFCAF CGCOG CHCHE CICIV CLCHL CMCMR CNCHN COCOL CRCRI
  CUCUB CVCPV CWCUW CYCYP CZCZE DEDEU DJDJI DKDNK DMDMA DODOM DZDZA ECECU EEEST EGEGY
  ERERI ESESP ETETH FIFIN FJFJI FMFSM FRFRA GAGAB GBGBR GDGRD GEGEO GFGUF GHGHA GIGIB GLGRL
  GMGMB GNGIN GPGLP GQGNQ GRGRC GTGTM GUGUM GWGNB GYGUY HKHKG HNHND HRHRV HTHTI HUHUN
  IDIDN IEIRL ILISR ININD IQIRQ IRIRN ISISL ITITA JMJAM JOJOR JPJPN KEKEN KGKGZ KHKHM
  KIKIR KMCOM KNKNA KPPRK KRKOR KWKWT KZKAZ LALAO LBLBN LCLCA LILIE LKLKA LRLBR LSLSO
  LTLTU LULUX LVLVA LYLBY MAMAR MCMCO MDMDA MEMNE MGMDG MHMHL MKMKD MLMLI MMMMR MNMNG
  MOMAC MQMTQ MRMRT MTMLT MUMUS MVMDV MWMWI MXMEX MYMYS MZMOZ NANAM NCNCL NENER NGNGA
  NINIC NLNLD NONOR NPNPL NRNRU NZNZL OMOMN PAPAN PEPER PFPYF PGPNG PHPHL PKPAK PLPOL
  PRPRI PSPSE PTPRT PWPLW PYPRY QAQAT REREU ROROU RSSRB RURUS RWRWA SASAU SBSLB SCSYC
  SDSDN SESWE SGSGP SISVN SKSVK SLSLE SMSMR SNSEN SOSOM SRSUR SSSSD STSTP SVSLV SYSYR
  SZSWZ TDTCD TGTGO THTHA TJTJK TLTLS TMTKM TNTUN TOTON TRTUR TTTTO TVTUV TZTZA UAUKR
  UGUGA USUSA UYURY UZUZB VCVCT VEVEN VNVNM VUVUT WSWSM YEYEM ZAZAF ZMZMB ZWZWE
`.trim().split(/\s+/).map((entry) => [entry.slice(0, 2), entry.slice(2)]));

export type CountryOption = { alpha3: string; locationCode: number; countryCode: string; name: string; languages: { code: string; name: string }[] };

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
/** Servers and browsers name these differently, which breaks React hydration, so the names are fixed here. */
const FIXED_NAMES: Record<string, string> = { HK: "Hong Kong", MO: "Macao", PS: "Palestine" };

export const COUNTRIES: CountryOption[] = DATA.trim().split(/\s+/).map((entry) => {
  const [countryCode, numeric, languages] = entry.split(":");
  return {
    alpha3: ALPHA3.get(countryCode) ?? "",
    locationCode: 2000 + Number(numeric),
    countryCode,
    name: FIXED_NAMES[countryCode] ?? (regionNames.of(countryCode) || countryCode),
    // English is offered everywhere, after the local languages.
    languages: [...new Set([...languages.split(","), "en"])].map((code) => ({ code, name: code === "tl" ? "Filipino" : languageNames.of(code) || code })),
  };
}).sort((a, b) => a.name.localeCompare(b.name, "en"));

/** Flag emoji for a two-letter country code. Windows shows the letters instead of a flag. */
export function countryFlag(countryCode: string) {
  return /^[A-Z]{2}$/.test(countryCode) ? String.fromCodePoint(...[...countryCode].map((letter) => 0x1f1a5 + letter.charCodeAt(0))) : "";
}
