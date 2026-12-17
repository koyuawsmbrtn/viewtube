import { getLocale } from '#lib/paraglide/runtime.js';

/** A language's own name, e.g. "Deutsch", "日本語". @param {string} locale */
export function languageName(locale) {
	try {
		const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
		return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
	} catch {
		return locale;
	}
}

/** Countries YouTube offers in its Location menu. */
export const COUNTRIES = 'DZ AR AU AT AZ BH BD BY BE BO BA BR BG KH CA CL CO CR HR CY CZ DK DO EC EG SV EE FI FR GE DE GH GR GT HN HK HU IS IN ID IQ IE IL IT JM JP JO KZ KE KW LA LV LB LY LI LT LU MY MT MX ME MA NP NL NZ NI NG MK NO OM PK PA PG PY PE PH PL PT PR QA RO RU SA SN RS SG SK SI ZA KR ES LK SE CH TW TZ TH TN TR UG UA AE GB US UY VE VN YE ZW'.split(' ');

/** @param {string} code */
export function countryName(code) {
	try {
		return new Intl.DisplayNames([getLocale()], { type: 'region' }).of(code) ?? code;
	} catch {
		return code;
	}
}

/** The chosen country, or the browser language's region. */
export function currentCountry() {
	const chosen = document.cookie.match(/(?:^|; )vt_gl=([A-Z]{2})/)?.[1];
	if (chosen) return chosen;
	const region = navigator.language.match(/-([A-Z]{2})$/)?.[1];
	return region ?? 'US';
}

/** @param {string} code */
export function setCountry(code) {
	document.cookie = `vt_gl=${code}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`;
}
