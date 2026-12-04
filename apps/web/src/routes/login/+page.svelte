<script lang="ts">
	import { signIn } from '@auth/sveltekit/client';
	import Button from '$lib/components/Button.svelte';
	import Input from '$lib/components/Input.svelte';
	import Label from '$lib/components/Label.svelte';

	let { form } = $props();

	let username = $state('');
	let password = $state('');
	let regRole = $state('user');
	let error = $state('');
	let loading = $state(false);
	let isRegister = $state(false);
	let registered = $state(false);

	// 从 URL 读取 Auth.js 错误（登录失败跳回 /login?error=CredentialsSignin 时展示）
	if (typeof window !== 'undefined') {
		const urlError = new URL(window.location.href).searchParams.get('error');
		if (urlError) {
			error = urlError === 'CredentialsSignin' ? '用户名或密码错误' : '登录失败，请重试';
			// 清除 URL 参数（避免刷新后重复提示）
			history.replaceState(null, '', window.location.pathname);
		}
	}

	const roleOptions = [
		{ value: 'tournament_manager', label: '赛事管理者', desc: '管理自己创建的赛事' },
		{ value: 'team_manager', label: '队伍管理员', desc: '管理自己的队伍与队员' },
		{ value: 'user', label: '普通用户', desc: '浏览赛事与报名' },
	];

	// 凭据错误码 → 用户可见文案；配置/系统错误只给通用提示，不泄露细节
	function loginErrorMessage(code?: string) {
		switch (code) {
			case 'CredentialsSignin': return '用户名或密码错误';
			case 'AccessDenied': return '登录被拒绝，请稍后重试';
			case 'Configuration': return '登录服务异常，请稍后重试';
			default: return '登录失败，请重试';
		}
	}

	async function doLogin() {
		error = '';
		if (!username || !password) { error = '请输入用户名和密码'; return; }
		loading = true;
		try {
			// redirect:false 让 signIn 返回 SignInResponse 而非直接跳转：成功返回 url，
			// 失败返回 error 码（url 为 null），不再依赖仅初始化一次的 URL 读取
			const result = await signIn('credentials', { username, password, redirectTo: '/', redirect: false });
			if (result?.ok && result.url) {
				// 与 signIn 内部 redirect:true 相同的跳转行为，不覆盖/不额外构造
				window.location.href = result.url;
			} else {
				error = loginErrorMessage(result?.error);
			}
		} catch {
			// 仅网络层异常会走到这里；不展示原始错误内容
			error = '登录失败，请重试';
		} finally {
			loading = false;
		}
	}

	function onRegisterSuccess() {
		registered = true;
		// 注册成功后自动切换回登录态并预填用户名
		isRegister = false;
		setTimeout(() => doLogin(), 50);
	}
</script>

<div class="min-h-screen flex items-center justify-center px-4 md:px-8">
	<div class="w-full max-w-md">
		<div class="border-2 border-black bg-white p-6 md:p-8">
			<h1 class="font-black text-2xl md:text-3xl tracking-tight text-black mb-2">
				{isRegister ? '注册' : '登录'}
			</h1>
			<p class="text-sm text-neutral-600 mb-6">Tournix — 管理后台</p>

			{#if error}
				<div role="alert" aria-live="assertive" class="border border-accent bg-accent/10 text-accent text-sm p-3 mb-4 font-bold">{error}</div>
			{/if}
			{#if form?.error}
				<div role="alert" aria-live="assertive" class="border border-accent bg-accent/10 text-accent text-sm p-3 mb-4 font-bold">{form.error}</div>
			{/if}
			{#if registered}
				<div role="status" aria-live="polite" class="border border-black bg-black text-white text-sm p-3 mb-4 font-bold">注册成功，正在登录…</div>
			{/if}

			{#if isRegister}
				<form method="POST" action="?/register" class="space-y-4">
					<div>
						<Label>选择角色</Label>
						<div class="space-y-2">
							{#each roleOptions as opt}
								<label
									class="flex items-center gap-3 border border-black px-3 py-2 cursor-pointer transition-colors duration-150 {regRole === opt.value ? 'bg-black text-white' : 'bg-white hover:bg-neutral-50'}"
								>
									<input type="radio" name="role" value={opt.value} bind:group={regRole} class="accent-white" />
									<div>
										<div class="text-sm font-bold">{opt.label}</div>
										<div class="text-xs {regRole === opt.value ? 'text-white/70' : 'text-neutral-500'}">{opt.desc}</div>
									</div>
								</label>
							{/each}
						</div>
					</div>
					<div>
						<Label for="regUsername">用户名</Label>
						<Input id="regUsername" name="username" type="text" bind:value={username} class="md:px-4 md:py-3" />
					</div>
					<div>
						<Label for="regPassword">密码</Label>
						<Input id="regPassword" name="password" type="password" bind:value={password} placeholder="至少 8 位，含字母和数字" class="md:px-4 md:py-3" />
						<p class="text-xs text-neutral-400 mt-1">至少 8 位，需包含字母和数字</p>
					</div>
					<Button type="submit" en="Register" class="w-full md:px-6 md:py-3">注册 →</Button>
				</form>
			{:else}
				<div class="space-y-4">
					<div>
						<Label for="username">用户名</Label>
						<Input id="username" type="text" bind:value={username} onkeydown={(e: KeyboardEvent) => e.key === 'Enter' && doLogin()} class="md:px-4 md:py-3" />
					</div>
					<div>
						<Label for="password">密码</Label>
						<Input id="password" type="password" bind:value={password} onkeydown={(e: KeyboardEvent) => e.key === 'Enter' && doLogin()} class="md:px-4 md:py-3" />
					</div>
					<Button onclick={doLogin} disabled={loading} en="Sign In" class="w-full md:px-6 md:py-3">
						{loading ? '登录中...' : '登录 →'}
					</Button>
				</div>
			{/if}

			<div class="mt-6 pt-4 border-t border-black/20 text-center text-sm">
				{#if isRegister}
					<span class="text-neutral-600">已有账号？</span>
					<button type="button" onclick={() => (isRegister = false)} class="font-bold text-black border-b border-black hover:text-accent hover:border-accent transition-colors duration-150">去登录 →</button>
				{:else}
					<span class="text-neutral-600">没有账号？</span>
					<button type="button" onclick={() => (isRegister = true)} class="font-bold text-black border-b border-black hover:text-accent hover:border-accent transition-colors duration-150">去注册 →</button>
				{/if}
			</div>
		</div>
	</div>
</div>