// Backward-compatible API for existing iOS consumers. Both platforms share one state.
export {
	installScreenReaderWatch as installVoiceOverWatch,
	screenReaderRunning as voiceOverRunning,
} from "./screen-reader.svelte.ts";
