import { useDemoState } from "@/lib/demo-state";
import { GTRANSLATE_ENABLED } from "@/lib/gtranslate";

// A deliberately small dictionary: navigation and the home screen switch language.
// Everything else stays in English, and Settings says so.
const hi: Record<string, string> = {
  Home: "होम",
  "Find work": "काम खोजें",
  "Hire someone": "किसी को काम पर रखें",
  "Post a task": "काम पोस्ट करें",
  "Book a service": "सेवा बुक करें",
  Explore: "खोजें",
  Activity: "गतिविधि",
  Messages: "संदेश",
  Business: "बिज़नेस",
  Admin: "एडमिन",
  Settings: "सेटिंग्स",
  "Help & support": "मदद और सहायता",
  Work: "काम",
  Post: "पोस्ट",
  Profile: "प्रोफ़ाइल",
  "Sign in": "साइन इन",
  "Good work starts right here.": "अच्छा काम यहीं से शुरू होता है।",
  "Find work, hire people, and get things done — all close to home.":
    "काम खोजें, लोगों को रखें और काम निपटाएँ — सब अपने आस-पास।",
  "What are you looking for?": "आप क्या खोज रहे हैं?",
  "Good opportunities nearby": "आस-पास अच्छे अवसर",
  "Find the right person": "सही व्यक्ति खोजें",
  "Trusted local professionals": "भरोसेमंद स्थानीय पेशेवर",
  "A good fit, nearby": "आपके लिए सही, पास में",
  "A little help around home": "घर के आस-पास थोड़ी मदद",
};
const hiExtra: Record<string, string> = {
  "Book a workman": "कारीगर बुक करें",
  "Become a workman": "कारीगर बनें",
  "Workman mode": "वर्कर मोड",
  Payments: "भुगतान",
  "Pick for me": "मेरे लिए चुनें",
  "Book now": "अभी बुक करें",
  "Post a job": "नौकरी पोस्ट करें",
  Call: "कॉल",
  Message: "संदेश",
};
const mr: Record<string, string> = {
  Home: "होम",
  "Find work": "काम शोधा",
  "Hire someone": "कामगार हवा",
  "Post a task": "काम पोस्ट करा",
  "Book a service": "सेवा बुक करा",
  "Book a workman": "कारागीर बुक करा",
  "Become a workman": "कारागीर व्हा",
  "Workman mode": "वर्कर मोड",
  Explore: "शोधा",
  Activity: "हालचाल",
  Messages: "संदेश",
  Business: "व्यवसाय",
  Settings: "सेटिंग्ज",
  "Help & support": "मदत",
  Work: "काम",
  Post: "पोस्ट",
  Profile: "प्रोफाइल",
  Payments: "पेमेंट",
  "Sign in": "साइन इन",
  "Pick for me": "माझ्यासाठी निवडा",
  "Book now": "आता बुक करा",
  "Post a job": "नोकरी पोस्ट करा",
  Call: "कॉल",
  Message: "संदेश",
  "Good work starts right here.": "चांगले काम इथूनच सुरू होते.",
  "What are you looking for?": "तुम्हाला काय हवे आहे?",
};
export type Lang = "English" | "हिन्दी" | "मराठी";
export const translate = (lang: Lang, text: string) => {
  if (GTRANSLATE_ENABLED) return text;
  return lang === "हिन्दी"
    ? (hiExtra[text] ?? hi[text] ?? text)
    : lang === "मराठी"
      ? (mr[text] ?? text)
      : text;
};
export function useT() {
  const { state } = useDemoState();
  return (text: string) => translate(state.settings.language, text);
}
