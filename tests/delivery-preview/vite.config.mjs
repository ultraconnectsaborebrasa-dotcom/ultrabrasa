import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';
const root=process.cwd();
export default defineConfig({publicDir:false,envPrefix:'DELIVERY_PREVIEW_',plugins:[react(),tailwind()],envDir:path.join(root,'tests/delivery-preview'),resolve:{alias:[
{find:'@/integrations/supabase/client',replacement:path.join(root,'tests/delivery-preview/supabase.ts')},
{find:'@/lib/whatsapp-open',replacement:path.join(root,'tests/delivery-preview/whatsapp.ts')},
{find:'@/lib/delivery-route.functions',replacement:path.join(root,'tests/delivery-preview/routes.ts')},
{find:'@tanstack/react-start',replacement:path.join(root,'tests/delivery-preview/start.ts')},
{find:'@',replacement:path.join(root,'src')}
]},build:{rollupOptions:{input:path.join(root,'tests/delivery-preview/index.html')}},server:{host:'127.0.0.1',port:4173,strictPort:true}});
