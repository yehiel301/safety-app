// Shared app state and navigation.
import { $ } from './util.js';
export const state = { site: null, sites: [] };
export const go = path => { location.hash = '#/' + path; };
export const setTitle = t => { $('#pageTitle').textContent = t; document.title = t === 'בטיחות באתר' ? t : t + ' - בטיחות באתר'; };
