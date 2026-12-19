/**
 * @file index.ts
 * @description The AI mark (AiMark.tsx, AiStreamingText.tsx; styles/ai.css): every machine-written text in the suite wears it.
 */
export { AiSpark, AiBlock, AiInline, AiSheet, AiChip, AiCite, ProvenanceLine, aiName } from './AiMark';
export type { AiAction, AiProvenance, AiSparkProps, AiSheetProps, AiBlockProps, AiInlineProps, AiChipProps, AiCiteProps, ProvenanceLineProps } from './AiMark';
export { AiStreamingText, useCalmMotion } from './AiStreamingText';
export type { AiStreamingTextProps } from './AiStreamingText';
