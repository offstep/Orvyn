import{createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode}from'react';
import{api,TelegramApiError}from'../services/telegram-api';
export type TgState='checking'|'disconnected'|'connected'|'unreachable';
export interface TelegramMe{id:string;username:string|null;first_name:string|null;last_name:string|null;verified:boolean}
interface CtxType{state:TgState;me:TelegramMe|null;error:string|null;refresh:()=>Promise<void>;disconnect:()=>Promise<void>;lastSyncAt:string|null}
const C=createContext<CtxType|null>(null);
export function TelegramProvider({children}:{children:ReactNode}){const[state,S]=useState<TgState>('checking'),[me,M]=useState<TelegramMe|null>(null),[error,E]=useState<string|null>(null),[lastSyncAt,L]=useState<string|null>(null),alive=useRef(true);
useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
const refresh=useCallback(async()=>{E(null);try{const r=await api<{connected:boolean}>('/telegram/status');if(!alive.current)return;if(!r.connected){M(null);S('disconnected');return}const profile=await api<TelegramMe>('/telegram/me');if(!alive.current)return;M(profile);S('connected');L(new Date().toISOString())}catch(e){if(alive.current){if(e instanceof TelegramApiError&&e.status===404){M(null);S('disconnected');E('Aucun compte Telegram valide n’est associé à cette session. Reconnecte Telegram.')}else if(e instanceof TelegramApiError&&e.status===401&&/telegram/i.test(e.message)){M(null);S('disconnected');E(e.message)}else{S('unreachable');E(e instanceof Error?e.message:'Serveur indisponible.')}}}},[]);
const disconnect=useCallback(async()=>{await api('/telegram/disconnect','DELETE');M(null);L(null);S('disconnected')},[]);
useEffect(()=>{void refresh()},[refresh]);const value=useMemo(()=>({state,me,error,refresh,disconnect,lastSyncAt}),[state,me,error,refresh,disconnect,lastSyncAt]);return <C.Provider value={value}>{children}</C.Provider>}
export function useTelegram(){const c=useContext(C);if(!c)throw new Error('useTelegram doit être utilisé dans TelegramProvider');return c}
