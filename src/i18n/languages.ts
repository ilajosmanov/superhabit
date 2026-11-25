type PhoneLanguage = { languageCode: string | null };

export function pickLanguage<L extends string>(
  supported: readonly [L, ...L[]],
  choice: string | null,
  phone: readonly PhoneLanguage[],
): L {
  const known = (code: string | null) => supported.find((language) => language === code);
  return (
    known(choice) ??
    phone.map(({ languageCode }) => known(languageCode?.toLowerCase() ?? null)).find(Boolean) ??
    supported[0]
  );
}
