/**
 * Accès protégé au site (Vercel Routing Middleware).
 *
 * Le site est FERMÉ par défaut : toute visite sans cookie d'accès reçoit la
 * page /maintenance/ (statut 401, non indexée). Sans SITE_PASSWORD, personne
 * ne peut se connecter, mais le site reste fermé. Le formulaire de cette page envoie l'identifiant et le mot de
 * passe à /acces/, qui pose un cookie et renvoie vers l'accueil.
 *
 * Variables (Vercel › Settings › Environment Variables) :
 *   SITE_PASSWORD  mot de passe d'accès (sans lui, aucune connexion possible)
 *   SITE_USER      identifiant attendu (facultatif : sinon, tout identifiant)
 *   SITE_PUBLIC    mettre à 1 pour ouvrir le site à tous (mise en ligne officielle)
 * Le mot de passe n'est jamais écrit dans le dépôt, qui est public.
 */
export const config = {
  matcher: ['/((?!_astro/|maintenance/|favicon\\.png|robots\\.txt).*)'],
};

const COOKIE = 'sassy_acces';
const MAINTENANCE = '/maintenance/';

async function jeton(secret) {
  const data = new TextEncoder().encode('sassy-acces:' + secret);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function lireCookie(request, nom) {
  for (const part of (request.headers.get('cookie') || '').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === nom) return part.slice(i + 1);
  }
  return null;
}

function rediriger(url, extra = {}) {
  return new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store', ...extra } });
}

export default async function middleware(request) {
  if (process.env.SITE_PUBLIC === '1') return; // site ouvert à tous
  const motDePasse = process.env.SITE_PASSWORD || '';

  const { pathname } = new URL(request.url);

  if (pathname === '/acces' || pathname === '/acces/') {
    if (request.method !== 'POST') return rediriger(MAINTENANCE);
    const form = await request.formData().catch(() => null);
    const identifiant = String(form?.get('log') ?? '').trim().toLowerCase();
    const saisi = String(form?.get('pwd') ?? '');
    const attendu = (process.env.SITE_USER || '').trim().toLowerCase();
    if (motDePasse && saisi === motDePasse && (!attendu || identifiant === attendu)) {
      const duree = form.get('rememberme') ? '; Max-Age=2592000' : '';
      return rediriger('/', {
        'Set-Cookie': `${COOKIE}=${await jeton(motDePasse)}; Path=/; HttpOnly; Secure; SameSite=Lax${duree}`,
      });
    }
    return rediriger(MAINTENANCE + '?erreur=1');
  }

  if (pathname === '/deconnexion' || pathname === '/deconnexion/') {
    return rediriger(MAINTENANCE, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
  }

  if (motDePasse && lireCookie(request, COOKIE) === (await jeton(motDePasse))) return; // accès autorisé

  const page = await fetch(new URL(MAINTENANCE, request.url));
  return new Response(page.body, {
    status: 401,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}
