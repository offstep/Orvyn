import {useCallback,useEffect,useState} from 'react';
import type {IconType} from 'react-icons';
import {LuLayoutDashboard,LuUserRound,LuCompass,LuSearch,LuActivity,LuChartColumn,LuTrendingUp,LuHistory,LuSettings,LuLifeBuoy,LuFolderOpen,LuUsers} from 'react-icons/lu';
export type RouteId='overview'|'accounts'|'explore'|'search'|'activity'|'resources'|'groups'|'analyses'|'trends'|'history'|'account'|'settings'|'help';
export interface RouteDef{id:RouteId;path:string;label:string;Icon:IconType;section:string;soon?:boolean}
export const ROUTES:RouteDef[]=[
{id:'overview',path:'/',label:'Vue d’ensemble',Icon:LuLayoutDashboard,section:'Espace'},
{id:'accounts',path:'/comptes',label:'Comptes suivis',Icon:LuUserRound,section:'Espace'},
{id:'explore',path:'/explorer',label:'Explorer',Icon:LuCompass,section:'Espace'},
{id:'search',path:'/recherche',label:'Recherche',Icon:LuSearch,section:'Espace'},
{id:'activity',path:'/activite',label:'Chronologie',Icon:LuActivity,section:'Analyse'},
{id:'resources',path:'/ressources',label:'Ressources',Icon:LuFolderOpen,section:'Bibliothèque'},
{id:'groups',path:'/groupes',label:'Groupes Telegram',Icon:LuUsers,section:'Espace'},
{id:'analyses',path:'/analyses',label:'Analyses',Icon:LuChartColumn,section:'Analyse',soon:true},
{id:'trends',path:'/tendances',label:'Tendances',Icon:LuTrendingUp,section:'Analyse',soon:true},
{id:'history',path:'/historique',label:'Historique',Icon:LuHistory,section:'Analyse',soon:true},
{id:'account',path:'/compte',label:'Mon compte',Icon:LuUserRound,section:'Compte'},
{id:'settings',path:'/parametres',label:'Paramètres',Icon:LuSettings,section:'Compte'},
{id:'help',path:'/aide',label:'Aide et assistance',Icon:LuLifeBuoy,section:'Compte'}];
export const MOBILE_TABS:RouteId[]=['overview','accounts','explore','activity','resources'];
const byPath=(h:string):RouteId=>{const m=/^#(\/[a-z-]*)$/.exec(h);return ROUTES.find(r=>r.path===(m?m[1]:'/'))?.id??'overview'};
export function useRoute(){const[route,setRoute]=useState<RouteId>(()=>byPath(window.location.hash));useEffect(()=>{const on=()=>setRoute(byPath(window.location.hash));window.addEventListener('hashchange',on);return()=>window.removeEventListener('hashchange',on)},[]);const go=useCallback((id:RouteId)=>{const d=ROUTES.find(r=>r.id===id)!;if(window.location.hash!=='#'+d.path)window.location.hash=d.path;else setRoute(id);window.scrollTo({top:0})},[]);return[route,go] as const}
