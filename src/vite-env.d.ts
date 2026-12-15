/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Hash del commit del build (estampado por vite.config.ts). */
  readonly VITE_APP_VERSION: string;
  readonly VITE_APP_COMMIT_AUTHOR: string;
  readonly VITE_APP_COMMIT_TITLE: string;
  readonly VITE_APP_COMMIT_DATE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'qrcode' {
  const QRCode: {
    toDataURL(text: string, options?: any): Promise<string>;
  };
  export default QRCode;
}

