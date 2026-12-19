/**
 * @file index.ts
 * @description The suite's clay engine for house and close-up pictures: the engine (stage, light pass, styles), the object library, the house and close-up renderers that draw a plain scene model, and the React wrapper. Import from `@frameer/ui/clay/house` (or `@frameer/clay/house` inside an app). The small shapes and drawings for single pictures are the clay kit (`@frameer/ui/clay`).
 */
export * from './colors';
export * from './styles';
export * from './stage';
export * from './light';
export * from './items';
export * from './house';
export * from './outline';
export * from './closeup';
export * from './scene';
export * from './render';
export * from './HousePicture';
export * as objects from './objects';
