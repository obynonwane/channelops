import { eq, and } from 'drizzle-orm';
import { waCreditAccounts, waCreditTransactions, waCountryRates, type Db } from '../db/index.js';

export type WaCategory = 'marketing' | 'utility' | 'authentication';

// E.164 prefix → ISO alpha-2. Sorted longest-first so more-specific prefixes win.
const PREFIX_MAP = (
  [
    ['+1242', 'BS'],
    ['+1246', 'BB'],
    ['+1264', 'AI'],
    ['+1268', 'AG'],
    ['+1284', 'VG'],
    ['+1340', 'VI'],
    ['+1345', 'KY'],
    ['+1441', 'BM'],
    ['+1473', 'GD'],
    ['+1649', 'TC'],
    ['+1664', 'MS'],
    ['+1670', 'MP'],
    ['+1671', 'GU'],
    ['+1684', 'AS'],
    ['+1721', 'SX'],
    ['+1758', 'LC'],
    ['+1767', 'DM'],
    ['+1784', 'VC'],
    ['+1787', 'PR'],
    ['+1809', 'DO'],
    ['+1829', 'DO'],
    ['+1849', 'DO'],
    ['+1868', 'TT'],
    ['+1869', 'KN'],
    ['+1876', 'JM'],
    ['+1939', 'PR'],
    ['+20', 'EG'],
    ['+212', 'MA'],
    ['+213', 'DZ'],
    ['+216', 'TN'],
    ['+218', 'LY'],
    ['+220', 'GM'],
    ['+221', 'SN'],
    ['+222', 'MR'],
    ['+223', 'ML'],
    ['+224', 'GN'],
    ['+225', 'CI'],
    ['+226', 'BF'],
    ['+227', 'NE'],
    ['+228', 'TG'],
    ['+229', 'BJ'],
    ['+230', 'MU'],
    ['+231', 'LR'],
    ['+232', 'SL'],
    ['+233', 'GH'],
    ['+234', 'NG'],
    ['+235', 'TD'],
    ['+236', 'CF'],
    ['+237', 'CM'],
    ['+238', 'CV'],
    ['+239', 'ST'],
    ['+240', 'GQ'],
    ['+241', 'GA'],
    ['+242', 'CG'],
    ['+243', 'CD'],
    ['+244', 'AO'],
    ['+245', 'GW'],
    ['+246', 'IO'],
    ['+247', 'AC'],
    ['+248', 'SC'],
    ['+249', 'SD'],
    ['+250', 'RW'],
    ['+251', 'ET'],
    ['+252', 'SO'],
    ['+253', 'DJ'],
    ['+254', 'KE'],
    ['+255', 'TZ'],
    ['+256', 'UG'],
    ['+257', 'BI'],
    ['+258', 'MZ'],
    ['+260', 'ZM'],
    ['+261', 'MG'],
    ['+262', 'RE'],
    ['+263', 'ZW'],
    ['+264', 'NA'],
    ['+265', 'MW'],
    ['+266', 'LS'],
    ['+267', 'BW'],
    ['+268', 'SZ'],
    ['+269', 'KM'],
    ['+27', 'ZA'],
    ['+290', 'SH'],
    ['+291', 'ER'],
    ['+297', 'AW'],
    ['+298', 'FO'],
    ['+299', 'GL'],
    ['+30', 'GR'],
    ['+31', 'NL'],
    ['+32', 'BE'],
    ['+33', 'FR'],
    ['+34', 'ES'],
    ['+350', 'GI'],
    ['+351', 'PT'],
    ['+352', 'LU'],
    ['+353', 'IE'],
    ['+354', 'IS'],
    ['+355', 'AL'],
    ['+356', 'MT'],
    ['+357', 'CY'],
    ['+358', 'FI'],
    ['+359', 'BG'],
    ['+36', 'HU'],
    ['+370', 'LT'],
    ['+371', 'LV'],
    ['+372', 'EE'],
    ['+373', 'MD'],
    ['+374', 'AM'],
    ['+375', 'BY'],
    ['+376', 'AD'],
    ['+377', 'MC'],
    ['+378', 'SM'],
    ['+380', 'UA'],
    ['+381', 'RS'],
    ['+382', 'ME'],
    ['+385', 'HR'],
    ['+386', 'SI'],
    ['+387', 'BA'],
    ['+389', 'MK'],
    ['+39', 'IT'],
    ['+40', 'RO'],
    ['+41', 'CH'],
    ['+420', 'CZ'],
    ['+421', 'SK'],
    ['+423', 'LI'],
    ['+43', 'AT'],
    ['+44', 'GB'],
    ['+45', 'DK'],
    ['+46', 'SE'],
    ['+47', 'NO'],
    ['+48', 'PL'],
    ['+49', 'DE'],
    ['+501', 'BZ'],
    ['+502', 'GT'],
    ['+503', 'SV'],
    ['+504', 'HN'],
    ['+505', 'NI'],
    ['+506', 'CR'],
    ['+507', 'PA'],
    ['+509', 'HT'],
    ['+51', 'PE'],
    ['+52', 'MX'],
    ['+53', 'CU'],
    ['+54', 'AR'],
    ['+55', 'BR'],
    ['+56', 'CL'],
    ['+57', 'CO'],
    ['+58', 'VE'],
    ['+590', 'GP'],
    ['+591', 'BO'],
    ['+592', 'GY'],
    ['+593', 'EC'],
    ['+595', 'PY'],
    ['+597', 'SR'],
    ['+598', 'UY'],
    ['+60', 'MY'],
    ['+61', 'AU'],
    ['+62', 'ID'],
    ['+63', 'PH'],
    ['+64', 'NZ'],
    ['+65', 'SG'],
    ['+66', 'TH'],
    ['+670', 'TL'],
    ['+673', 'BN'],
    ['+674', 'NR'],
    ['+675', 'PG'],
    ['+676', 'TO'],
    ['+677', 'SB'],
    ['+678', 'VU'],
    ['+679', 'FJ'],
    ['+680', 'PW'],
    ['+681', 'WF'],
    ['+682', 'CK'],
    ['+683', 'NU'],
    ['+685', 'WS'],
    ['+686', 'KI'],
    ['+687', 'NC'],
    ['+688', 'TV'],
    ['+689', 'PF'],
    ['+690', 'TK'],
    ['+691', 'FM'],
    ['+692', 'MH'],
    ['+7', 'RU'],
    ['+81', 'JP'],
    ['+82', 'KR'],
    ['+84', 'VN'],
    ['+850', 'KP'],
    ['+852', 'HK'],
    ['+853', 'MO'],
    ['+855', 'KH'],
    ['+856', 'LA'],
    ['+86', 'CN'],
    ['+880', 'BD'],
    ['+886', 'TW'],
    ['+90', 'TR'],
    ['+91', 'IN'],
    ['+92', 'PK'],
    ['+93', 'AF'],
    ['+94', 'LK'],
    ['+95', 'MM'],
    ['+960', 'MV'],
    ['+961', 'LB'],
    ['+962', 'JO'],
    ['+963', 'SY'],
    ['+964', 'IQ'],
    ['+965', 'KW'],
    ['+966', 'SA'],
    ['+967', 'YE'],
    ['+968', 'OM'],
    ['+970', 'PS'],
    ['+971', 'AE'],
    ['+972', 'IL'],
    ['+973', 'BH'],
    ['+974', 'QA'],
    ['+975', 'BT'],
    ['+976', 'MN'],
    ['+977', 'NP'],
    ['+98', 'IR'],
    ['+992', 'TJ'],
    ['+993', 'TM'],
    ['+994', 'AZ'],
    ['+995', 'GE'],
    ['+996', 'KG'],
    ['+998', 'UZ'],
    ['+1', 'US'],
  ] as Array<[string, string]>
).sort((a, b) => b[0].length - a[0].length);

export function phoneToCountryCode(phone: string): string {
  const normalised = phone.startsWith('+') ? phone : `+${phone}`;
  for (const [prefix, code] of PREFIX_MAP) {
    if (normalised.startsWith(prefix)) return code;
  }
  return 'XX';
}

export async function getWaRate(db: Db, countryCode: string, category: WaCategory): Promise<number> {
  const row = await db.query.waCountryRates.findFirst({
    where: and(eq(waCountryRates.countryCode, countryCode), eq(waCountryRates.category, category)),
    columns: { credits: true },
  });
  if (row) return row.credits;

  // Fall back to XX (global default)
  if (countryCode !== 'XX') return getWaRate(db, 'XX', category);
  return 4; // hard-coded safety default
}

export async function estimateWaCost(
  db: Db,
  channels: { externalId: string | null }[],
  category: WaCategory,
): Promise<number> {
  let total = 0;
  for (const ch of channels) {
    const countryCode = ch.externalId ? phoneToCountryCode(ch.externalId) : 'XX';
    total += await getWaRate(db, countryCode, category);
  }
  return total;
}

export async function checkWaCredits(
  db: Db,
  orgId: string,
  channels: { externalId: string | null }[],
  category: WaCategory,
): Promise<void> {
  const total = await estimateWaCost(db, channels, category);
  if (total === 0) return;

  const acct = await db.query.waCreditAccounts.findFirst({
    where: eq(waCreditAccounts.orgId, orgId),
    columns: { balance: true },
  });
  const balance = acct?.balance ?? 0;

  if (balance < total) {
    throw new Error(
      `Insufficient WhatsApp credits. This send requires ${total} credit${total !== 1 ? 's' : ''} but your balance is ${balance}. Top up in Settings → WhatsApp Credits.`,
    );
  }
}

export async function deductWaCredits(
  db: Db,
  orgId: string,
  amount: number,
  description: string,
  referenceId?: string,
): Promise<void> {
  if (amount <= 0) return;
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(waCreditAccounts).where(eq(waCreditAccounts.orgId, orgId)).limit(1);
    const current = existing?.balance ?? 0;
    const newBalance = Math.max(0, current - amount);
    if (existing) {
      await tx
        .update(waCreditAccounts)
        .set({ balance: newBalance, updatedAt: new Date() })
        .where(eq(waCreditAccounts.orgId, orgId));
    } else {
      await tx.insert(waCreditAccounts).values({ orgId, balance: 0 });
    }
    await tx.insert(waCreditTransactions).values({
      orgId,
      type: 'debit',
      amount: -amount,
      balanceAfter: newBalance,
      description,
      ...(referenceId ? { referenceId } : {}),
    });
  });
}
