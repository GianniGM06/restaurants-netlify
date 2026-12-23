/* Connexion du propriétaire : un token GitHub sans permission, dont le serveur
   vérifie l'identité. « Rester connecté » le garde en localStorage, sinon il
   disparaît avec l'onglet (sessionStorage). */

import { fetchSession } from './api.js';

const KEY = 'github-token';

export const auth = {
  token: null,
  login: null,
  expired: false, // la session enregistrée vient d'être refusée

  async signIn(token, remember) {
    const { login } = await fetchSession(token);
    this.signOut();
    this.token = token;
    this.login = login;
    (remember ? localStorage : sessionStorage).setItem(KEY, token);
  },

  /** Reprend la session enregistrée. Une panne réseau ne déconnecte pas : seul un refus efface le token. */
  async restore() {
    const token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY);
    if (!token) return false;
    try {
      this.login = (await fetchSession(token)).login;
      this.token = token;
      return true;
    } catch (error) {
      this.expired = error.status === 401 || error.status === 403;
      if (this.expired) this.signOut();
      return false;
    }
  },

  signOut() {
    this.token = null;
    this.login = null;
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  },
};
