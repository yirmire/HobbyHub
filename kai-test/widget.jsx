import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  KidAgeGate, KidAgeGateError, KidAgeGateFail, KidAgeGatePass, KidAgeGatePending,
  KidAgeGateProhibited, KidCoreProvider, KidSessionProvider, KidSessionVerifyAge,
  KidSessionVerifyAgeError, KidSessionVerifyAgeFail, KidSessionVerifyAgePass,
  KidSessionVerifyAgePending
} from '@k-id/core-react';
import { ptBR } from '@k-id/core-react/localizations';

function CheckApproval({ onCheck }) {
  useEffect(() => { onCheck(); }, [onCheck]);
  return <p>Consultando o resultado no servidor.</p>;
}

export function mountKaiWidget(element, { attempt, onClaim, onCheck }) {
  if (!/^kgp_test_[\w-]+$/.test(attempt.publishableKey)) throw new Error('Chave de teste inválida.');
  const theme = getComputedStyle(element);
  const variables = Object.fromEntries([
    ['colorPrimary', '--purple'],
    ['colorSurface', '--panel'],
    ['colorText', '--ink'],
    ['colorBorder', '--line']
  ].map(([key, css]) => [key, theme.getPropertyValue(css).trim()]));
  const root = createRoot(element);
  root.render(
    <KidCoreProvider
      publishableKey={attempt.publishableKey}
      baseUrl="https://kai-api.test.k-id.com/fapi/v1"
      localization={ptBR}
      appearance={{ variables }}
    >
      <KidSessionProvider
        jurisdiction="BR"
        challengeId={attempt.sessionId ? undefined : attempt.challengeId}
        sessionId={attempt.sessionId}
        onClaim={onClaim}
        onSession={onCheck}
      >
        <KidAgeGate>
          <KidAgeGatePending><p>Confira seu e-mail e conclua a etapa no Kai.</p></KidAgeGatePending>
          <KidAgeGateProhibited><p>O HobbyHub é exclusivo para pessoas com 18 anos ou mais.</p></KidAgeGateProhibited>
          <KidAgeGateFail><p>O Kai não confirmou sua elegibilidade. Você pode iniciar uma nova tentativa.</p></KidAgeGateFail>
          <KidAgeGateError><p>Não foi possível abrir a verificação. Tente novamente.</p></KidAgeGateError>
          <KidAgeGatePass>
            <KidSessionVerifyAge>
              <KidSessionVerifyAgePending><p>Conclua a aferição pelo link enviado por e-mail.</p></KidSessionVerifyAgePending>
              <KidSessionVerifyAgeFail><p>Não foi possível confirmar sua maioridade.</p></KidSessionVerifyAgeFail>
              <KidSessionVerifyAgeError><p>A aferição ficou indisponível. Tente novamente.</p></KidSessionVerifyAgeError>
              <KidSessionVerifyAgePass><CheckApproval onCheck={onCheck} /></KidSessionVerifyAgePass>
            </KidSessionVerifyAge>
          </KidAgeGatePass>
        </KidAgeGate>
      </KidSessionProvider>
    </KidCoreProvider>
  );
  return () => root.unmount();
}
