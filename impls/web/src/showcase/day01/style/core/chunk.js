// [C0] GLSL 조각 묶음 규칙.
// 각 기법 모듈은 자기 GLSL을 chunk()로 감싸 내보낸다. 조각은 필요한 다른 조각을 deps로 먼저 넣고,
// #ifndef 가드로 감싸므로 한 셰이더에 같은 조각이 여러 번 들어가도 한 번만 정의된다.
// 그래서 셰이더는 "쓰는 기법 조각"만 나열하면 되고, 의존 순서를 손으로 맞추지 않아도 된다.
export const chunk = (name, deps, body) => `${deps.join('\n')}
#ifndef STYLE_${name}
#define STYLE_${name}
${body}
#endif
`;
