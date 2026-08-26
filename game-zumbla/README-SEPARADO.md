# Zumbla — projeto separado

## Teste local

Requer Node.js 18+.

```bat
cd /d "%USERPROFILE%\Downloads\game-zumbla-separated"
npm start
```

Abra `http://localhost:3000`.

Sem `ALLIANCE_API_BASE_URL`, o servidor usa uma API local de teste em memória para cadastro/login e endpoints básicos do jogo. Reiniciar o servidor apaga os usuários locais.

## Produção

O navegador chama somente `/api/...` no mesmo domínio do Zumbla. O `server.js` pode encaminhar essas chamadas para o backend central, evitando CORS no navegador:

```bat
set ALLIANCE_API_BASE_URL=https://SEU-BACKEND-REAL.com
npm start
```

Não use `https://api.goalliancehub.com` até esse domínio existir e apontar para seu backend real.
