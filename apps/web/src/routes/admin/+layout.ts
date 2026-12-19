// 管理后台全部数据依赖 Neon JWT（浏览器端获取），SSR 拿不到会话：
// 关闭 SSR，让 load 在浏览器执行（配合 $lib/api/client 的 apiFetch 自动附加 Bearer）。
export const ssr = false;