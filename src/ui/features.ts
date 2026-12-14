/**
 * Importing a picture is still being tuned, so it is only on while developing and testing.
 * A production build leaves it out unless it is built with VITE_IMAGE_IMPORT=on.
 */
export const IMAGE_IMPORT_ENABLED: boolean = import.meta.env.DEV || import.meta.env.VITE_IMAGE_IMPORT === 'on';
