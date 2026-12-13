import { WEEKDAY_NAMES } from './scheduler.js'
import type { UserSettings } from './store.js'

export type Language = 'ar' | 'en'

export interface Strings {
  start: (name: string) => string
  help: string
  settings: (s: UserSettings) => string
  languageSaved: string
  alertsOn: string
  alertsOff: string
  resultsOn: string
  resultsOff: string
  digestOn: (hour: number) => string
  digestOff: string
  muted: (minutes: number) => string
  unmuted: string
  noEvents: string
  todayTitle: string
  weekTitle: string
  nextTitle: string
  tomorrowTitle: string
  digestTitle: (day: string) => string
  timezoneSaved: (zone: string) => string
  timezoneInvalid: string
  impactsSaved: (list: string) => string
  currenciesSaved: (list: string) => string
  leadSaved: (minutes: string) => string
  chooseLanguage: string
  chooseImpact: string
  chooseLead: string
  chooseDigestHour: string
  chooseTimezoneHint: string
  chooseImpactHint: string
  buttonLanguage: string
  buttonImpact: string
  buttonCurrencies: string
  buttonLead: string
  buttonDigest: string
  buttonToday: string
  buttonTomorrow: string
  buttonWeek: string
  buttonNext: string
  buttonSettings: string
  buttonAbout: string
  buttonMenu: string
  buttonBack: string
  buttonAlerts: string
  buttonResults: string
  buttonTimezone: string
  buttonMute: string
  accessDenied: string
  usageCurrency: string
  usageImpact: string
  usageLead: string
  usageTz: string
  usageDigest: string
  usageMute: string
  usageWeekly: string
  all: string
  labelWeekly: string
  buttonWeekly: string
  weeklyStatus: (on: boolean, day: number, hour: number) => string
  chooseWeeklyDay: string
  weeklyOn: (day: string, hour: number) => string
  weeklyOff: string
  disableWeekly: string
  weeklyTitle: string
  // Menu and settings copy
  tagline: string
  subtitleEmpty: string
  nextRelease: string
  alertsStatus: (on: boolean) => string
  resultsStatus: (on: boolean) => string
  digestStatus: (on: boolean, hour: number) => string
  filterStatus: (impacts: string, currencies: string) => string
  beforeEvent: string
  settingsTitle: string
  settingsHint: string
  labelAlerts: string
  labelResults: string
  labelDigest: string
  labelImpact: string
  labelCurrencies: string
  labelLead: string
  labelTimezone: string
  labelStatus: string
  on: string
  off: string
  mutedLabel: string
  activeLabel: string
  allCurrencies: string
  disableDigest: string
  unmuteButton: string
  aboutTitle: string
  aboutBody: string
  aboutData: string
  aboutPrivacy: string
  aboutOpenSource: string
  aboutVersion: string
  saved: string
  banned: string
  maintenance: string
}

const en: Strings = {
  start: name => `Welcome ${name}.\n\nI watch the economic calendar and warn you before high-impact releases, so a data spike never catches you off guard.`,
  help: `Commands\n/today — today's events\n/tomorrow — tomorrow's events\n/week — next 7 days\n/next [n] — next events\n/menu — main menu\n/settings — alerts, filters, language\n/alerts_on, /alerts_off — reminders\n/results_on, /results_off — actual value after a release\n/weekly sun 18 — weekly report on Sunday at 18:00\n/digest 8 — daily digest at 08:00\n/mute 60 — pause for 60 minutes\n/tz Asia/Amman — timezone\n/impact high,medium — impact filter\n/currency USD,EUR — currency filter\n/lead 5,15,30 — minutes before the event\n/lang ar|en — language`,
  settings: s => `Alerts: ${s.alertsEnabled ? 'on' : 'off'} · Digest: ${s.digestEnabled ? `${s.digestHour}:00` : 'off'} · ${s.timeZone}`,
  languageSaved: 'Language updated.',
  alertsOn: 'Reminders are on.',
  alertsOff: 'Reminders are off.',
  resultsOn: 'Result messages are on. I will post the actual value after each release.',
  resultsOff: 'Result messages are off.',
  digestOn: hour => `Daily digest enabled at ${String(hour).padStart(2, '0')}:00 your time.`,
  digestOff: 'Daily digest disabled.',
  muted: minutes => `Muted for ${minutes} minutes.`,
  unmuted: 'Reminders are active again.',
  noEvents: 'No matching events in this period.',
  todayTitle: 'Today',
  weekTitle: 'Next 7 days',
  nextTitle: 'Next events',
  tomorrowTitle: 'Tomorrow',
  digestTitle: day => `Good morning — ${day}`,
  timezoneSaved: zone => `Timezone set to ${zone}.`,
  timezoneInvalid: 'That timezone is not valid. Example: Asia/Amman, Europe/London, America/New_York.',
  impactsSaved: list => `Impact filter: ${list}.`,
  currenciesSaved: list => `Currencies: ${list || 'all'}.`,
  leadSaved: minutes => `Reminders now go out ${minutes} minutes before the event.`,
  chooseLanguage: 'Choose your language',
  chooseImpact: 'Which impact levels should trigger alerts?',
  chooseLead: 'How many minutes before the event?',
  chooseDigestHour: 'At what hour should the daily digest arrive?',
  chooseTimezoneHint: 'Send your timezone as a message, for example Asia/Amman.',
  chooseImpactHint: 'Tap Settings to widen the filters.',
  buttonLanguage: 'Language',
  buttonImpact: 'Impact',
  buttonCurrencies: 'Currencies',
  buttonLead: 'Lead time',
  buttonDigest: 'Digest',
  buttonToday: 'Today',
  buttonTomorrow: 'Tomorrow',
  buttonWeek: 'Week',
  buttonNext: 'Next',
  buttonSettings: 'Settings',
  buttonAbout: 'About',
  buttonMenu: 'Menu',
  buttonBack: 'Back',
  buttonAlerts: 'Alerts',
  buttonResults: 'Results',
  buttonTimezone: 'Timezone',
  buttonMute: 'Mute',
  accessDenied: 'This bot is private.',
  usageCurrency: 'Usage: /currency USD,EUR (or /currency all)',
  usageImpact: 'Usage: /impact high,medium,low',
  usageLead: 'Usage: /lead 5,15,30,60',
  usageTz: 'Usage: /tz Asia/Amman',
  usageDigest: 'Usage: /digest 8 or /digest off',
  usageMute: 'Usage: /mute 60 or /mute off',
  usageWeekly: 'Usage: /weekly sun 18 or /weekly off',
  all: 'all',
  labelWeekly: 'Weekly report',
  buttonWeekly: 'Weekly',
  weeklyStatus: (on, day, hour) => `Weekly ${on ? `on ${WEEKDAY_NAMES[day]} at ${String(hour).padStart(2, '0')}:00` : 'off'}`,
  chooseWeeklyDay: 'Pick the weekday (sun to sat).',
  weeklyOn: (day, hour) => `Weekly report enabled on ${day} by ${String(hour).padStart(2, '0')}:00 your time.`,
  weeklyOff: 'Weekly report disabled.',
  disableWeekly: 'Turn off',
  weeklyTitle: 'Weekly overview',
  tagline: 'Your edge before the release: reminders, filters and a clean view of the economic calendar.',
  subtitleEmpty: 'Nothing scheduled',
  nextRelease: 'Next release',
  alertsStatus: on => `Alerts ${on ? 'enabled' : 'disabled'}`,
  resultsStatus: on => `Results ${on ? 'enabled' : 'disabled'}`,
  digestStatus: (on, hour) => `Digest ${on ? `at ${String(hour).padStart(2, '0')}:00` : 'off'}`,
  filterStatus: (impacts, currencies) => `Impacts: ${impacts || 'all'} · Currencies: ${currencies}`,
  beforeEvent: 'before the release',
  settingsTitle: 'Settings',
  settingsHint: 'Everything here is a switch. Tap a row to change it, nothing is locked.',
  labelAlerts: 'Alerts',
  labelResults: 'Results',
  labelDigest: 'Digest',
  labelImpact: 'Impact',
  labelCurrencies: 'Currencies',
  labelLead: 'Lead time',
  labelTimezone: 'Timezone',
  labelStatus: 'Status',
  on: 'on',
  off: 'off',
  mutedLabel: 'muted',
  activeLabel: 'active',
  allCurrencies: 'All',
  disableDigest: 'Turn off',
  unmuteButton: 'Unmute',
  aboutTitle: 'About this bot',
  aboutBody: 'Built on the open-source econ-calendar library: a typed scraper for the ForexFactory calendar with timezone-aware events, filters and ICS export.',
  aboutData: 'Data: ForexFactory public weekly feed, cached for 10 minutes.',
  aboutPrivacy: 'Privacy: I store only your Telegram id, timezone and filters. No analytics, no tracking.',
  aboutOpenSource: 'Source code: github.com/abodjmal2004/econ-calendar',
  aboutVersion: 'econ-calendar-bot 0.1.0 · MIT',
  saved: 'Saved.',
  banned: 'You are blocked from using this bot.',
  maintenance: 'The bot is under maintenance. Please try again later.'
}

const ar: Strings = {
  start: name => `أهلًا ${name}.\n\nأنا أراقب التقويم الاقتصادي وأنبّهك قبل الأخبار القوية، حتى لا تفاجئك حركة السوق.`,
  help: `الأوامر\n/today — أخبار اليوم\n/tomorrow — أخبار بكرة\n/week — أخبار 7 أيام\n/next [عدد] — الأخبار القادمة\n/menu — القائمة الرئيسية\n/settings — التنبيهات والفلاتر واللغة\n/alerts_on و /alerts_off — التنبيهات\n/results_on و /results_off — القيمة الفعلية بعد الخبر\n/weekly sun 18 — ملخص أسبوعي الأحد الساعة 18:00\n/digest 8 — ملخص يومي الساعة 08:00\n/mute 60 — إيقاف مؤقت 60 دقيقة\n/tz Asia/Amman — المنطقة الزمنية\n/impact high,medium — فلتر التأثير\n/currency USD,EUR — فلتر العملات\n/lead 5,15,30 — قبل الخبر بعدد دقائق\n/lang ar|en — اللغة`,
  settings: s => `التنبيهات: ${s.alertsEnabled ? 'مفعّلة' : 'متوقفة'} · الملخص: ${s.digestEnabled ? `${s.digestHour}:00` : 'متوقف'} · ${s.timeZone}`,
  languageSaved: 'تم تحديث اللغة.',
  alertsOn: 'التنبيهات مفعّلة.',
  alertsOff: 'التنبيهات متوقفة.',
  resultsOn: 'رسائل النتائج مفعّلة. رح أبعت القيمة الفعلية بعد كل خبر.',
  resultsOff: 'رسائل النتائج متوقفة.',
  digestOn: hour => `تم تفعيل الملخص اليومي الساعة ${String(hour).padStart(2, '0')}:00 بتوقيتك.`,
  digestOff: 'تم إيقاف الملخص اليومي.',
  muted: minutes => `تم الإيقاف المؤقت لمدة ${minutes} دقيقة.`,
  unmuted: 'رجعنا ننبّهك.',
  noEvents: 'لا توجد أخبار مطابقة في هذه الفترة.',
  todayTitle: 'اليوم',
  weekTitle: 'الأيام السبعة القادمة',
  nextTitle: 'الأخبار القادمة',
  tomorrowTitle: 'بكرة',
  digestTitle: day => `صباح الخير — أخبار ${day}`,
  timezoneSaved: zone => `تم ضبط المنطقة الزمنية على ${zone}.`,
  timezoneInvalid: 'المنطقة الزمنية غير صحيحة. مثال: Asia/Amman أو Europe/London أو America/New_York.',
  impactsSaved: list => `فلتر التأثير: ${list}.`,
  currenciesSaved: list => `العملات: ${list || 'الكل'}.`,
  leadSaved: minutes => `صار التنبيه قبل الخبر بـ ${minutes} دقيقة.`,
  chooseLanguage: 'اختر اللغة',
  chooseImpact: 'أي مستويات التأثير تفعّل التنبيه؟',
  chooseLead: 'كم دقيقة قبل الخبر؟',
  chooseDigestHour: 'أي ساعة يوصلك الملخص اليومي؟',
  chooseTimezoneHint: 'ابعت منطقتك الزمنية كرسالة، مثال Asia/Amman.',
  chooseImpactHint: 'اضغط الإعدادات لتوسيع الفلاتر.',
  buttonLanguage: 'اللغة',
  buttonImpact: 'التأثير',
  buttonCurrencies: 'العملات',
  buttonLead: 'وقت التنبيه',
  buttonDigest: 'الملخص',
  buttonToday: 'اليوم',
  buttonTomorrow: 'بكرة',
  buttonWeek: 'الأسبوع',
  buttonNext: 'التالي',
  buttonSettings: 'الإعدادات',
  buttonAbout: 'حول',
  buttonMenu: 'القائمة',
  buttonBack: 'رجوع',
  buttonAlerts: 'التنبيهات',
  buttonResults: 'النتائج',
  buttonTimezone: 'المنطقة الزمنية',
  buttonMute: 'كتم',
  accessDenied: 'هذا البوت خاص.',
  usageCurrency: 'الاستخدام: /currency USD,EUR أو /currency all',
  usageImpact: 'الاستخدام: /impact high,medium,low',
  usageLead: 'الاستخدام: /lead 5,15,30,60',
  usageTz: 'الاستخدام: /tz Asia/Amman',
  usageDigest: 'الاستخدام: /digest 8 أو /digest off',
  usageMute: 'الاستخدام: /mute 60 أو /mute off',
  usageWeekly: 'الاستخدام: /weekly sun 18 أو /weekly off',
  all: 'الكل',
  labelWeekly: 'الملخص الأسبوعي',
  buttonWeekly: 'الأسبوع',
  weeklyStatus: (on, day, hour) => `الأسبوع ${on ? `على ${WEEKDAY_NAMES[day]} الساعة ${String(hour).padStart(2, '0')}:00` : 'متوقف'}`,
  chooseWeeklyDay: 'اختر اليوم (من sun إلى sat).',
  weeklyOn: (day, hour) => `تم تفعيل الملخص الأسبوعي يوم ${day} الساعة ${String(hour).padStart(2, '0')}:00 بتوقيتك.`,
  weeklyOff: 'تم إيقاف الملخص الأسبوعي.',
  disableWeekly: 'إيقاف',
  weeklyTitle: 'نظرة أسبوعية',
  tagline: 'أفضليتك قبل الخبر: تنبيهات وفلاتر وعرض نظيف للتقويم الاقتصادي.',
  subtitleEmpty: 'لا يوجد شيء مجدول',
  nextRelease: 'الخبر القادم',
  alertsStatus: on => `التنبيهات ${on ? 'مفعّلة' : 'متوقفة'}`,
  resultsStatus: on => `النتائج ${on ? 'مفعّلة' : 'متوقفة'}`,
  digestStatus: (on, hour) => `الملخص ${on ? `الساعة ${String(hour).padStart(2, '0')}:00` : 'متوقف'}`,
  filterStatus: (impacts, currencies) => `قوة الأخبار: ${impacts || 'الكل'} · العملات: ${currencies}`,
  beforeEvent: 'قبل الخبر',
  settingsTitle: 'الإعدادات',
  settingsHint: 'كل شي هون مفتاح: اضغط على أي صف لتغييره، ولا شي إجباري.',
  labelAlerts: 'التنبيهات',
  labelResults: 'النتائج',
  labelDigest: 'الملخص اليومي',
  labelImpact: 'التأثير',
  labelCurrencies: 'العملات',
  labelLead: 'وقت التنبيه',
  labelTimezone: 'المنطقة الزمنية',
  labelStatus: 'الحالة',
  on: 'مفعّل',
  off: 'متوقف',
  mutedLabel: 'صامت',
  activeLabel: 'نشط',
  allCurrencies: 'الكل',
  disableDigest: 'إيقاف',
  unmuteButton: 'إلغاء الكتم',
  aboutTitle: 'حول البوت',
  aboutBody: 'مبني على مكتبة econ-calendar مفتوحة المصدر: ساحب بيانات للتقويم الاقتصادي مع أوقات حسب منطقتك وفلاتر وتصدير ICS.',
  aboutData: 'المصدر: تغذية ForexFactory العامة، مع كاش 10 دقائق.',
  aboutPrivacy: 'الخصوصية: نخزّن فقط معرّف تليجرام والمنطقة الزمنية والفلاتر. بدون تحليلات أو تتبع.',
  aboutOpenSource: 'الكود: github.com/abodjmal2004/econ-calendar',
  aboutVersion: 'econ-calendar-bot 0.1.0 · MIT',
  saved: 'تم الحفظ.',
  banned: 'أنت محظور من استخدام البوت.',
  maintenance: 'البوت قيد الصيانة حاليًا، جرّب بعد شوي.'
}

export const dictionaries: Record<Language, Strings> = { en, ar }

export function t(settings: Pick<UserSettings, 'language'>): Strings {
  return dictionaries[settings.language] ?? dictionaries.en
}
