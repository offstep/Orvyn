# ORVYN — confidentialité, sécurité et facturation

## Sources et périmètre

ORVYN présente des informations issues de sources Telegram publiques accessibles au compte connecté. Les messages du compte sont séparés des mentions publiques. Une mention n'est jamais présentée comme une publication écrite par le compte mentionné. Les contenus privés, les données cachées et les relations privées ne font pas partie du périmètre.

Chaque élément doit conserver sa source et sa date lorsqu'elles sont disponibles. Une donnée absente ou non vérifiable doit rester indiquée comme telle ; elle ne doit pas être reconstituée ou inventée.

## Sessions Telegram

Les sessions Telegram sont chiffrées côté serveur avec `SESSION_ENCRYPTION_KEY`, stockées dans un fichier associé à l'identifiant UUID Supabase de l'utilisateur, et supprimées lors de la déconnexion. Les codes et mots de passe de connexion ne doivent jamais être journalisés ou renvoyés au navigateur. Les fichiers de session doivent rester hors du dépôt Git et sur un stockage persistant protégé.

## Limitation des requêtes

Les routes d'authentification et de recherche publique disposent de limites de requêtes en mémoire. Les clés de limitation sont des empreintes HMAC, et non des adresses IP ou des jetons bruts. Cette protection est locale à une instance : une architecture multi-instance devra utiliser un compteur partagé (par exemple Redis) avant mise à l'échelle.

## Isolation des données

Les dossiers et données utilisateur doivent être filtrés par l'identifiant authentifié côté serveur et protégés par les politiques RLS Supabase. Toute nouvelle table doit inclure un propriétaire explicite, des politiques SELECT/INSERT/UPDATE/DELETE cohérentes, et des tests d'accès croisé entre deux utilisateurs.

## Facturation

La facturation n'est pas activée. Aucun prix, prélèvement ou crédit payant n'est appliqué. La facturation à l'usage ne pourra être activée qu'après choix et configuration d'un prestataire, définition publique des unités et prix, et vérification des webhooks côté serveur.

## Contribution humanitaire

Aucun pourcentage de revenus ni don n'est annoncé comme effectif. Toute contribution future devra être documentée, calculable et vérifiable avant qu'ORVYN ne la présente comme active.

## Déploiement

Les secrets doivent être configurés dans les variables d'environnement du service, jamais dans le frontend, le dépôt ou les logs. Les contrôles de sécurité doivent être revus avant une ouverture publique ou une montée en charge.

## Phase 6 — audit des privilèges SQL

Les tables `tracked_accounts`, `observations` et `activity_logs` ont RLS activé. Les politiques `SELECT`, `INSERT`, `UPDATE` et `DELETE` limitent les opérations à `auth.uid() = user_id`; les observations et journaux sont également liés au compte et à son propriétaire par des clés étrangères composites. Les privilèges `TRUNCATE`, `REFERENCES` et `TRIGGER` inutiles ont été retirés des rôles `anon` et `authenticated`, car `TRUNCATE` ne suit pas les politiques RLS. Les tests SQL après migration confirment que ni `anon` ni `authenticated` ne peuvent exécuter `TRUNCATE` sur ces trois tables.

L'audit Supabase signale encore que la protection des mots de passe compromis est désactivée. Ce réglage relève de la configuration Auth du projet et doit être activé dans le tableau de bord Supabase avant de considérer l'audit sécurité comme entièrement vert.


## Phase 7 — tests de sécurité et contrôles de régression

La CI exécute maintenant des tests ciblés sur les protections du backend : validation UUID des chemins de session, chiffrement et permissions des fichiers de session, absence de fuite du contenu de session, expiration des défis de connexion, filtrage des métadonnées OTP, en-têtes HTTP de sécurité et limitation des tentatives d'authentification. Ces tests ne remplacent pas un test d'intrusion ni une vérification multi-utilisateur en production.

La protection Supabase contre les mots de passe compromis reste un réglage du tableau de bord Auth. Elle est disponible sur les offres Pro et supérieures. Ne pas la déclarer activée tant que le tableau de bord ne confirme pas le réglage.


## Phase 8 — collecte publique approfondie

La route authentifiée `GET /telegram/public-research/{username}` rassemble dans un même résultat le profil public observé, les publications que la recherche Telegram attribue explicitement au compte cible et les publications publiques de tiers qui mentionnent explicitement son username. Les deux familles de messages restent séparées ; un chevauchement est signalé par URL sans fusionner les attributions.

Chaque collecte renvoie l'heure d'observation, les termes de recherche, le nombre de pages parcourues, les compteurs par famille et le curseur de pagination disponible. Les plafonds de recherche sont signalés comme une couverture plafonnée ; même lorsqu'un plafond n'est pas atteint, ORVYN ne prétend pas avoir récupéré un historique complet. Les résultats restent limités à ce que la recherche publique Telegram retourne au compte connecté.

Cette amélioration ne contourne aucune restriction Telegram et ne collecte ni conversations privées, ni numéros de téléphone, ni adresses IP, ni contacts ou statuts cachés. Les mentions de tiers ne sont jamais présentées comme des messages écrits par le compte cible.


Les mentions publiques conservent également une attribution d'auteur à trois états : cible, autre auteur ou auteur non vérifiable. L'attribution utilise uniquement les identifiants d'expéditeur fournis avec le résultat public Telegram ; le username de l'auteur n'est affiché que si Telegram le fournit publiquement. Une attribution inconnue reste inconnue, sans déduction à partir du texte ou du groupe source.


## Phase 9 — indexation multi-fournisseurs

La route authentifiée `GET /telegram/public-index/{username}` interroge trois index publics indépendants :
- Brave Search : découverte de pages publiques Telegram via une requête limitée aux domaines `t.me` et `telegram.me`. Le fournisseur est activé uniquement si `BRAVE_SEARCH_API_KEY` est configurée côté serveur.
- GDELT DOC : recherche de références dans la presse et les contenus d'actualité indexés publiquement.
- Wikimedia : recherche de pages encyclopédiques publiques.

Les fournisseurs sont interrogés en parallèle. ORVYN normalise les URL HTTP(S), retire les doublons, conserve le fournisseur, le domaine, le titre, l'extrait et la date lorsqu'elle est fournie. Un fournisseur absent, limité ou indisponible ne bloque pas les autres.

Les résultats GDELT et Wikimedia, comme toute correspondance hors Telegram, sont des correspondances textuelles du username et ne constituent jamais une preuve d'identité avec le compte Telegram cible. Ils restent séparés des publications Telegram attribuées et des mentions. Les clés d'API sont uniquement côté serveur. La route applique une limite de huit requêtes par minute et par utilisateur authentifié.


## Phase 10 — index persistant des observations publiques

Les messages attribués au compte, les mentions publiques et les correspondances d'index externes peuvent être conservés dans `public.observations`. Chaque ligne conserve le propriétaire Supabase, le compte suivi, le fournisseur/source, l'URL, l'identifiant de la source, le type d'événement, l'extrait, la date de publication lorsqu'elle existe, la date de collecte et les métadonnées de provenance.

L'écriture utilise la session Supabase de l'utilisateur et les politiques RLS existantes. Le compte Telegram est rattaché à `tracked_accounts` par propriétaire, plateforme et handle ; les observations sont dédupliquées par compte et identifiant de source. Les lectures sont limitées au propriétaire et au compte suivi. Aucun secret `service_role` n'est envoyé au navigateur.

Les résultats d'index externes restent explicitement non vérifiés : un username identique n'établit pas une identité commune. Les messages Telegram attribués à la cible restent distincts des mentions publiées par des tiers. Les dates de publication et de collecte ne sont pas confondues.

La consultation de l'historique persistant ne lance pas de collecte automatique. Les rafraîchissements restent déclenchés par l'utilisateur ; aucun traitement planifié ni collecte en arrière-plan n'est activé dans cette phase.


## Phase 11 — Telegram Bot API

ORVYN can connect one Telegram bot per authenticated ORVYN user through the official Bot API. The bot token is verified with `getMe`, encrypted at rest with the server-side Fernet key, stored in a user-specific file with restrictive permissions, and never returned to the browser. Disconnecting removes the encrypted token file.

A bot is created by its owner through Telegram's official `@BotFather` flow; ORVYN does not impersonate BotFather or create bots through an unofficial mechanism. The initial management surface supports connection status, disconnection and sending a text message to a chat ID or public channel username. A recipient must start the bot first, and channel posting requires the bot to have the appropriate permissions. Incoming updates, webhook configuration, multi-bot support and automated alert rules are not yet implemented.

Bot API tokens are credentials. They must not be entered in support chats, logs, public source code or client-side configuration. The owner should revoke a leaked token through BotFather immediately.
