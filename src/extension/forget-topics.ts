import * as vscode from "vscode";
import type { Language } from "../shared/view";

const prompt = {
  english: ["Forget the topics you learned from chats in this project?", "This deletes their saved quizzes and progress. Your chats and code lessons stay.", "Forget topics"],
  hinglish: ["Is project ki chats se jo topics tumne seekhe, unhe bhool jaun?", "Unke saved quizzes aur progress delete ho jayenge. Tumhari chats aur code lessons rahenge.", "Topics bhool jao"],
  hindi: ["इस प्रोजेक्ट की चैट से तुमने जो विषय सीखे, उन्हें भूल जाऊँ?", "उनके सहेजे हुए सवाल और प्रगति मिट जाएँगे। तुम्हारी चैट और कोड के पाठ रहेंगे।", "विषय भूल जाओ"],
} as const;

export async function confirmForgetTopics(language: Language) {
  const [question, detail, forget] = prompt[language];
  return await vscode.window.showWarningMessage(question, { modal: true, detail }, forget) === forget;
}
