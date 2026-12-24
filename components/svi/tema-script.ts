/** Script que se corre antes de pintar para no mostrar un destello claro en modo oscuro (preferencia guardada o la del sistema). */
export const SCRIPT_TEMA = `try{var t=localStorage.getItem('svi-tema');if(t==='oscuro'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
