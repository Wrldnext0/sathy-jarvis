import { GoogleGenAI } from "@google/genai";
import { blobToBase64 } from "./audioUtils";
import { SYSTEM_INSTRUCTION } from "../constants";

export async function analyzeFile(apiKey: string, file: File): Promise<string> {
  const ai = new GoogleGenAI({ apiKey });
  const base64Data = await blobToBase64(file);
  
  const model = 'gemini-2.5-flash'; 

  const analysisPrompt = `
    ${SYSTEM_INSTRUCTION}

    COMMAND: SCAN FILE.
    
    PROTOCOL:
    1. EXTRACT DATA.
    2. SUMMARIZE BRIEFLY.
    3. LIST KEY POINTS.
    4. SUGGEST ACTION.

    FORMAT:
    📁 **FILE SCAN COMPLETE**
    **TYPE**: [Type]
    **DATA**: [Brief Summary]
    **INSIGHTS**:
    - [Point 1]
    - [Point 2]
    **ACTION**: [Next Step]
  `;

  try {
    const response = await ai.models.generateContent({
        model,
        contents: {
        parts: [
            { inlineData: { mimeType: file.type || 'application/octet-stream', data: base64Data } },
            { text: analysisPrompt }
        ]
        }
    });

    return response.text || "SCAN COMPLETE. NO OUTPUT.";
  } catch (error: any) {
    console.error("File Analysis Error:", error);
    return `FAILED. REASON: ${error.message || "UNKNOWN"}`;
  }
}