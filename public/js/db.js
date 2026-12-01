// Cliente do Supabase (carregado como módulo ES, sem build).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO') && !SUPABASE_KEY.startsWith('SUA-');
export const sb = configured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
