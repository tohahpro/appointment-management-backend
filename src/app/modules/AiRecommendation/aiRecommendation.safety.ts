const emergencyPatterns = [
    // English
    /chest\s+(pain|pressure|tightness)/i,
    /difficulty\s+(in\s+)?breathing/i,
    /shortness\s+of\s+breath/i,
    /can(?:not|'t)\s+breathe/i,
    /severe\s+bleeding/i,
    /unconscious/i,
    /seizure/i,
    /sudden\s+weakness/i,
    /sudden\s+vision\s+loss/i,
    /severe\s+abdominal\s+pain/i,
    /suicid/i,
    /kill\s+myself/i,

    // Bengali
    /বুকে\s*ব্যথা/u,
    /বুকে\s*চাপ/u,
    /শ্বাসকষ্ট/u,
    /শ্বাস\s*নিতে\s*পারছি\s*না/u,
    /অজ্ঞান/u,
    /খিঁচুনি/u,
    /প্রচুর\s*রক্তপাত/u,
    /আত্মহত্যা/u,

    // Banglish
    /buke?\s*(betha|byatha|pain)/i,
    /buk\s*bet[h]?a/i,
    /shash\s*kosto/i,
    /sas\s*kosto/i,
    /shash\s*nite\s*parchi\s*na/i
];

export const hasEmergencyWarning = (
    text: string
): boolean => {
    const normalizedText = text.normalize("NFKC");

    return emergencyPatterns.some(pattern =>
        pattern.test(normalizedText)
    );
};