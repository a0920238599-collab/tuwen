
export interface ImageData {
  id: string;
  file: File;
  previewUrl: string;
  base64: string;
  mimeType: string;
}

export enum GenerationStatus {
  IDLE = 'IDLE',
  GENERATING = 'GENERATING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED'
}

export interface TextAnalysisItem {
  original: string;
  isCorrect: boolean;
  correction?: string;
  explanation?: string;
}

export interface GeneratedResult {
  id: string;
  referenceImageId?: string; // Optional because source-only edit has no reference
  candidates: string[];      // Array of base64 strings
  selectedCandidateIndex: number; // Which one is currently showing/to be downloaded
  status: GenerationStatus;
  error?: string;
  usedPrompt?: string; // The prompt actually used to generate this result
  textAnalysis?: {
    status: 'IDLE' | 'ANALYZING' | 'COMPLETED' | 'FAILED';
    result?: TextAnalysisItem[]; // Changed from string to structured array
    rawResponse?: string; // Fallback in case JSON parsing fails
  };
}

export interface SwapTask {
  id: string; // Unique ID for the task itself
  sourceImage: ImageData; // The specific source image used for this task
  referenceImage: ImageData | null; // Null implies "Source Edit Mode"
  result: GeneratedResult;
}

export interface MarketingSuggestion {
  title: string;       // Chinese title of the selling point (e.g. "Waterproof")
  russianCopy: string; // The Russian slogan
  visualGuide: string; // Instructions on how to modify the image
  reasoning: string;   // Why this point matters
}
