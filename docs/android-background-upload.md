# ORVYN — Préparation du transfert Android en arrière-plan

## État actuel

La version web utilise désormais l'API de transfert reprenable :
- création/reprise d'une session via `POST /resources/uploads` ;
- envoi de blocs binaires de 4 Mio via `PUT /resources/uploads/{upload_id}/chunks/{index}` ;
- finalisation via `POST /resources/uploads/{upload_id}/complete` ;
- liste des sessions interrompues via `GET /resources/uploads`.

Les blocs reçus sont conservés côté serveur. Si le navigateur ou le réseau coupe, l'utilisateur peut rouvrir ORVYN et sélectionner à nouveau le même fichier ; l'application saute les blocs déjà reçus.

## Limite de la PWA

Une page web ne peut pas garantir un transfert si Android tue le navigateur ou le processus PWA. La reprise au prochain lancement est prise en charge, mais ce n'est pas un transfert natif permanent.

## Architecture de l'application Android à construire

Créer un client Android natif (Kotlin) qui réutilise l'API ORVYN :
1. L'utilisateur choisit un export via Android Storage Access Framework (`ACTION_OPEN_DOCUMENT`) et accorde un accès persistant à l'URI.
2. L'application crée une session ORVYN et conserve localement l'URI, l'identifiant de session, le nom, la taille et les blocs confirmés.
3. Un `WorkManager` `CoroutineWorker` envoie les blocs de 4 Mio en séquence, avec contraintes réseau et politique de reprise exponentielle.
4. L'authentification Supabase est récupérée via le stockage sécurisé de l'application ; aucun jeton ne doit être placé dans les données d'entrée WorkManager, les journaux ou les notifications.
5. Le worker actualise l'état de progression, reprend les blocs manquants après redémarrage et finalise l'import.
6. Une notification Android persistante affiche l'avancement et une notification finale indique le succès ou l'échec.
7. L'application interroge ensuite le statut de la ressource ; l'indexation reste exécutée par le serveur.

## Conditions de sécurité et de fiabilité

- Chaque route d'upload est protégée par le JWT Supabase et chaque session est isolée par utilisateur.
- Le worker doit vérifier que l'URI reste lisible avant de reprendre.
- La finalisation serveur vérifie que tous les blocs sont présents et que la taille reconstituée correspond à la taille annoncée.
- Les erreurs réseau doivent laisser les blocs validés intacts.
- Les fichiers temporaires et sessions abandonnées devront être purgés automatiquement après une durée définie.
- Ne jamais déclarer un transfert « terminé » avant la réponse de confirmation du serveur.

## À ne pas confondre

Le transfert natif Android en arrière-plan n'est pas encore livré dans ce dépôt : il nécessite un véritable projet Android et une intégration de l'authentification Supabase native. Le mécanisme serveur de blocs reprenables est la fondation commune aux versions web et Android.
