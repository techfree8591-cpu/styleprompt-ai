/**
 * Lightweight i18n registry.
 *
 * Only languages present in `availableLanguages` are shown in the UI language
 * picker. Each language ships a complete dictionary (see ./translations/*.ts),
 * so the UI never falls back to raw keys — English is the source of truth and
 * the last-resort fallback for any key a locale happens to miss.
 */

import { translations } from "./translations";

export type LanguageCode =
  | "en"
  | "es"
  | "fr"
  | "de"
  | "it"
  | "pt"
  | "ru"
  | "ar"
  | "hi"
  | "bn"
  | "zh"
  | "ja"
  | "ko"
  | "tr"
  | "id"
  | "vi"
  | "th"
  | "nl"
  | "pl"
  | "uk";

export interface LanguageMeta {
  code: LanguageCode;
  label: string; // native name, e.g. "English"
  locale: string; // Intl locale, e.g. "en-US"
  dir?: "ltr" | "rtl";
}

export interface TranslationDict {
  common: {
    cancel: string;
    save: string;
    delete: string;
    rename: string;
    duplicate: string;
    search: string;
    loading: string;
    copied: string;
    back: string;
    confirm: string;
    copy: string;
    close: string;
  };
  nav: {
    dashboard: string;
    newAnalysis: string;
    styleLibrary: string;
    history: string;
    favorites: string;
    compare: string;
    settings: string;
    account: string;
  };
  auth: {
    welcomeBack: string;
    createAccount: string;
    continueWithGoogle: string;
    continueAsGuest: string;
    email: string;
    password: string;
    forgotPassword: string;
    resetPassword: string;
    newPassword: string;
    verifyEmailNotice: string;
    guestModeHint: string;
    or: string;
    signInSubtitle: string;
    signUpSubtitle: string;
    forgotSubtitle: string;
    resetSubtitle: string;
    verifySubtitle: string;
    noAccountNeeded: string;
    newHere: string;
    createAccountLink: string;
    alreadyHaveAccount: string;
    signInLink: string;
    signIn: string;
    signUp: string;
    backToSignIn: string;
    sendResetLink: string;
    updatePassword: string;
    resendEmail: string;
    checkYourEmail: string;
    verificationSentTo: string;
    openEmailAndConfirm: string;
    goToSignIn: string;
    pleaseEnterEmail: string;
    pleaseEnterEmailPassword: string;
    passwordTooShort: string;
    resetLinkSent: string;
    passwordUpdated: string;
    freeTierDaily: string;
  };
  settings: {
    title: string;
    subtitle: string;
    account: string;
    appearance: string;
    language: string;
    notifications: string;
    privacy: string;
    security: string;
    subscription: string;
    exportData: string;
    deleteAccount: string;
    about: string;
    profile: string;
    interfaceLanguage: string;
    languageDescription: string;
    theme: string;
    themeDescription: string;
    displayName: string;
    username: string;
    emailLabel: string;
    country: string;
    selectCountry: string;
    preferredLanguage: string;
    ageOptional: string;
    genderOptional: string;
    preferNotToSay: string;
    female: string;
    male: string;
    nonbinary: string;
    other: string;
    bioOptional: string;
    saveChanges: string;
    savedCheck: string;
    profileUpdated: string;
    yourPlan: string;
    freeBadge: string;
    proBadge: string;
    unlimitedAnalyses: string;
    usedOfFreeToday: string;
    freeTierFallback: string;
    notificationsTitle: string;
    notificationsDescription: string;
    privacyTitle: string;
    privacyDescription: string;
    securityTitle: string;
    securityDescription: string;
    exportDataTitle: string;
    exportDataDescription: string;
    exportJson: string;
    deleteAccountTitle: string;
    deleteAccountDescription: string;
    deleteMyData: string;
    aboutDescription: string;
    version: string;
    visionEngine: string;
    persistence: string;
    signOut: string;
    guestSession: string;
    authenticated: string;
    signedIn: string;
    guest: string;
    viewAccount: string;
    deleteLocalDataConfirm: string;
  };
  home: {
    badge: string;
    titleNew: string;
    titleAccent: string;
    subtitle: string;
    stepUpload: string;
    stepExtract: string;
    stepGetPrompt: string;
    analyzeStyle: string;
    dailyLimitReached: string;
    freeAnalysesLeft: string;
    dailyFreeLimit: string;
    leftToday: string;
    usedAllToday: string;
    viewPlans: string;
    recentAnalyses: string;
    uploading: string;
  };
  dashboard: {
    guestRunning: string;
    signedInRunning: string;
    newAnalysis: string;
    newAnalysisDesc: string;
    creditsLeft: string;
    analyses: string;
    allTime: string;
    favorites: string;
    savedStyles: string;
    recentAnalyses: string;
    viewAll: string;
    libraryStartsHere: string;
    analyzeFirstImage: string;
    analyzeImage: string;
    collections: string;
    manage: string;
    recentActivity: string;
    saved: string;
    couldNotLoadDashboard: string;
  };
  compare: {
    title: string;
    subtitle: string;
    comparisonComplete: string;
    savedToHistory: string;
    newComparison: string;
    twoImages: string;
    imageVsSaved: string;
    stepUpload: string;
    stepCompare: string;
    stepMerged: string;
    imageA: string;
    imageB: string;
    savedStyle: string;
    noSavedStyles: string;
    analyzeImageFirst: string;
    searchLibrary: string;
    noStylesMatch: string;
    compareStyles: string;
    selectBothImages: string;
    selectImageAndSaved: string;
    overallSimilarity: string;
    closelyRelated: string;
    partiallySimilar: string;
    distinctStyles: string;
    copySummary: string;
    copied: string;
    export: string;
    howStylesCompare: string;
    styleDnaComparison: string;
    dimensionsDescription: string;
    similar: string;
    different: string;
    mergedPrompt: string;
    mergedPromptSubtitle: string;
    negativePrompt: string;
    negativePromptSubtitle: string;
    comparisonHistory: string;
    historyHint: string;
    vs: string;
    noComparisons: string;
    noComparisonsDesc: string;
    openFullAnalysis: string;
    conf: string;
    comparisonCompleteToast: string;
    comparisonDeleted: string;
    summaryCopied: string;
    uploading: string;
  };
  history: {
    title: string;
    favoritesTitle: string;
    subtitle: string;
    favoritesSubtitle: string;
    all: string;
    favorites: string;
    searchHistory: string;
    noMatches: string;
    noFavoritesYet: string;
    noAnalysesYet: string;
    tryDifferentSearch: string;
    saveWithHeart: string;
    analyzeFirstImage: string;
    analyzeImage: string;
    today: string;
    yesterday: string;
    lastWeek: string;
    lastMonth: string;
    older: string;
    addToFavorites: string;
    removeFromFavorites: string;
  };
  library: {
    title: string;
    subtitle: string;
    delete: string;
    cancel: string;
    newCollection: string;
    grid: string;
    list: string;
    searchStyles: string;
    all: string;
    favorites: string;
    collectionName: string;
    create: string;
    collections: string;
    deleteCollection: string;
    noMatchingStyles: string;
    libraryEmpty: string;
    tryDifferentFilters: string;
    analyzeImageSaved: string;
    analyzeImage: string;
    addToCollectionTitle: string;
    noCollectionsYet: string;
    select: string;
    deselect: string;
    renameStyle: string;
    duplicate: string;
    addToCollection: string;
    deleteItem: string;
    savedToFavorites: string;
    removedFromFavorites: string;
    styleDuplicated: string;
    styleDeleted: string;
    stylesDeleted: string;
    collectionCreated: string;
    addedToCollection: string;
    collectionDeleted: string;
    styleRenamed: string;
    deleteConfirm: string;
    bulkDeleteConfirm: string;
  };
  results: {
    styleLibrary: string;
    thisAnalysis: string;
    provider: string;
    date: string;
    confidence: string;
    styleDna: string;
    generationPrompt: string;
    generationPromptSubtitle: string;
    negativePrompt: string;
    negativePromptSubtitle: string;
    copyPrompt: string;
    copied: string;
    saved: string;
    saveToLibrary: string;
    duplicate: string;
    delete: string;
    export: string;
    couldNotLoadAnalysis: string;
    analysisNotFound: string;
    analyzeNewImage: string;
    promptCopied: string;
    analysisDeleted: string;
    savedToLibraryToast: string;
    removedFromLibrary: string;
    renameStyle: string;
    styleName: string;
    saveLabel: string;
    couldNotCopy: string;
  };
  upload: {
    dropImage: string;
    browseFiles: string;
    maxSize: string;
    replace: string;
    remove: string;
    compressedNote: string;
    chooseJpgPngWebp: string;
    fileTooLarge: string;
  };
  loader: {
    analyzing: string;
    stageLighting: string;
    stagePalette: string;
    stageComposition: string;
    stageTextures: string;
    stageMood: string;
    stagePrompt: string;
  };
}

export { translations };

export const availableLanguages: LanguageMeta[] = [
  { code: "en", label: "English", locale: "en-US" },
  { code: "es", label: "Español", locale: "es-ES" },
  { code: "fr", label: "Français", locale: "fr-FR" },
  { code: "de", label: "Deutsch", locale: "de-DE" },
  { code: "it", label: "Italiano", locale: "it-IT" },
  { code: "pt", label: "Português", locale: "pt-PT" },
  { code: "ru", label: "Русский", locale: "ru-RU" },
  { code: "ar", label: "العربية", locale: "ar-SA", dir: "rtl" },
  { code: "hi", label: "हिन्दी", locale: "hi-IN" },
  { code: "bn", label: "বাংলা", locale: "bn-BD" },
  { code: "zh", label: "中文", locale: "zh-CN" },
  { code: "ja", label: "日本語", locale: "ja-JP" },
  { code: "ko", label: "한국어", locale: "ko-KR" },
  { code: "tr", label: "Türkçe", locale: "tr-TR" },
  { code: "id", label: "Bahasa Indonesia", locale: "id-ID" },
  { code: "vi", label: "Tiếng Việt", locale: "vi-VN" },
  { code: "th", label: "ไทย", locale: "th-TH" },
  { code: "nl", label: "Nederlands", locale: "nl-NL" },
  { code: "pl", label: "Polski", locale: "pl-PL" },
  { code: "uk", label: "Українська", locale: "uk-UA" },
];

export const DEFAULT_LANGUAGE: LanguageCode = "en";

export function isTranslated(code: string): code is LanguageCode {
  return code in translations;
}
