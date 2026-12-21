<script lang="ts">
	import { Eye, EyeOff, Check, Trophy } from 'lucide-svelte';
	import { getAuthToken, getNeonAuth, resetAuthTokenCache } from '$lib/neon-auth';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import Input from '$lib/components/Input.svelte';
	import Label from '$lib/components/Label.svelte';

	/**
	 * 登录/注册（Neon Managed Better Auth）：
	 * - 登录：signIn.email({ email, password })
	 * - 注册：signUp.email({ email, password, name })，成功后自动读回当前用户
	 * 不打印密码/token/cookie/URL，也不展示原始错误对象。
	 */
	type RegisterRole = 'user' | 'team_manager' | 'tournament_manager';
	let name = $state('');
	let email = $state('');
	let password = $state('');
	let regRole = $state<RegisterRole>('user');
	let error = $state('');
	let loading = $state(false);
	let isRegister = $state(false);
	let isForgot = $state(false);
	let resetStep = $state<'email' | 'code'>('email');
	let resetOtp = $state('');
	let resendCooldown = $state(0);
	let resetTimer: ReturnType<typeof setInterval> | undefined;
	let resetMessage = $state('');
	let registered = $state(false);
	let showPassword = $state(false);

	const roleOptions: { value: RegisterRole; label: string; desc: string }[] = [
		{ value: 'user', label: '普通用户', desc: '浏览赛事与报名参赛' },
		{ value: 'team_manager', label: '队伍管理员', desc: '创建并管理自己的队伍与队员' },
		{ value: 'tournament_manager', label: '赛事管理者', desc: '创建并管理自己的赛事与赛程' },
	];

	const pwLen = $derived(password.length >= 8);
	const pwLetter = $derived(/[A-Za-z]/.test(password));
	const pwDigit = $derived(/\d/.test(password));

	/** 仅允许站内回跳，防开放重定向 */
	function safeRedirect(): string {
		const target = page.url.searchParams.get('redirect') ?? '/';
		return target.startsWith('/') && !target.startsWith('//') ? target : '/';
	}

	/** 错误码/文案 → 用户可见提示；不泄露配置、原始响应或 URL */
	function friendlyError(err: unknown): string {
		let status = 0;
		let message = '';
		if (err && typeof err === 'object') {
			if ('status' in err && typeof (err as { status?: unknown }).status === 'number') {
				status = (err as { status: number }).status;
			}
			if ('message' in err && typeof (err as { message?: unknown }).message === 'string') {
				message = (err as { message: string }).message;
			}
		}
		if (status === 403) return '账号已被封禁，请联系管理员';
		if (/already|exist/i.test(message)) return '该邮箱已注册，请直接登录';
		if (status === 401 || /credential|password|invalid/i.test(message)) return '邮箱或密码错误';
		if (status === 422 || /email/i.test(message)) return '请输入有效的邮箱与密码';
		return isRegister ? '注册失败，请重试' : '登录失败，请重试';
	}

	async function submit() {
		error = '';
		registered = false;
		if (isRegister && !name.trim()) {
			error = '请输入昵称';
			return;
		}
		if (!email.trim() || !password) {
			error = isRegister ? '请输入昵称、邮箱和密码' : '请输入邮箱和密码';
			return;
		}
		if (isRegister && (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))) {
			error = '密码至少 8 位，且需包含字母和数字';
			return;
		}
		loading = true;
		try {
			const auth = getNeonAuth();
			const result = isRegister
				? await auth.signUp.email({ email: email.trim(), password, name: name.trim() })
				: await auth.signIn.email({ email: email.trim(), password });
			if (result?.error) {
				error = friendlyError(result.error);
				return;
			}
			// 读回当前 Neon 用户（注册即自动登录）；本地映射在整页跳转后由 initAuth 完成
			const session = await auth.getSession();
			if (!session?.data?.user) {
				error = isRegister ? '注册失败，请重试' : '登录失败，请重试';
				return;
			}
			if (isRegister) {
				// 注册成功后立即同步所选身份与昵称到本地 users 表（后端严禁提权为 admin）
				resetAuthTokenCache();
				const token = await getAuthToken();
				if (!token) {
					error = '账号已创建，但获取登录令牌失败，请重新登录';
					return;
				}
				const roleRes = await fetch('/api/v1/auth/role', {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({ role: regRole, display_name: name.trim() }),
				});
				if (!roleRes.ok) {
					error = '账号已创建，但设置身份失败，请登录后重试';
					return;
				}
				registered = true;
			}
			// 整页跳转：新会话下重建全部内存状态（登录态/通知/权限），并读取本地映射用户
			setTimeout(() => {
				window.location.href = safeRedirect();
			}, isRegister ? 400 : 0);
		} catch (err) {
			error = friendlyError(err);
		} finally {
			loading = false;
		}
	}

	function startCooldown() {
		clearInterval(resetTimer);
		resendCooldown = 60;
		resetTimer = setInterval(() => {
			if (resendCooldown <= 1) {
				resendCooldown = 0;
				clearInterval(resetTimer);
			} else {
				resendCooldown -= 1;
			}
		}, 1000);
	}

	function setMode(register: boolean) {
		isForgot = false;
		if (isRegister === register) return;
		isRegister = register;
		error = '';
		registered = false;
		resetMessage = '';
		password = '';
		showPassword = false;
	}

	function openForgot() {
		isForgot = true;
		isRegister = false;
		resetStep = 'email';
		resetOtp = '';
		error = '';
		registered = false;
		resetMessage = '';
		password = '';
		showPassword = false;
	}

	function backToLogin() {
		isForgot = false;
		isRegister = false;
		error = '';
		password = '';
		showPassword = false;
	}

	async function sendResetOtp() {
		error = '';
		resetMessage = '';
		const addr = email.trim();
		if (!addr || !addr.includes('@')) {
			error = '请输入有效的注册邮箱';
			return;
		}
		loading = true;
		try {
			const auth = getNeonAuth();
			const res = await auth.emailOtp.sendVerificationOtp({ email: addr, type: 'forget-password' });
			if (res?.error) {
				error = '验证码发送失败，请确认邮箱格式并稍后重试';
				return;
			}
			resetStep = 'code';
			resetMessage = '如果该邮箱已注册，6 位验证码已发送，请查收邮件（含垃圾箱）';
			startCooldown();
		} catch {
			error = '验证码发送失败，请稍后重试';
		} finally {
			loading = false;
		}
	}

	async function confirmResetPassword() {
		error = '';
		resetMessage = '';
		const addr = email.trim();
		const code = resetOtp.trim();
		if (!addr || !code) {
			error = '请输入邮箱和验证码';
			return;
		}
		if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
			error = '新密码至少 8 位，且需包含字母和数字';
			return;
		}
		loading = true;
		try {
			const auth = getNeonAuth();
			const res = await auth.emailOtp.resetPassword({ email: addr, otp: code, password });
			if (res?.error) {
				error = '验证码错误或已过期，请核对后重试';
				return;
			}
			clearInterval(resetTimer);
			resendCooldown = 0;
			isForgot = false;
			isRegister = false;
			resetStep = 'email';
			resetOtp = '';
			password = '';
			showPassword = false;
			resetMessage = '密码已重置，请使用新密码登录';
		} catch {
			error = '密码重置失败，请稍后重试';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		return () => clearInterval(resetTimer);
	});

	function toggleMode() {
		setMode(!isRegister);
	}
</script>

<svelte:head>
	<title>登录 / 注册 — Tournix</title>
</svelte:head>

<div class="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 md:px-8">
	<div class="w-full max-w-md">
		<div class="rounded-2xl border border-zinc-200 bg-white shadow-xl p-7 md:p-8">
			<div class="flex items-center gap-2.5 mb-6">
				<span class="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center shadow-sm shrink-0">
					<Trophy size={18} strokeWidth={2.25} class="text-white" aria-hidden="true" />
				</span>
				<div>
					<div class="font-bold text-base text-zinc-950 leading-none">Tournix</div>
					<div class="text-[11px] text-zinc-400 mt-0.5">电竞赛事管理平台</div>
				</div>
			</div>

			<h1 class="font-bold text-2xl tracking-tight text-zinc-950 mb-1">
				{isForgot ? '重置密码' : isRegister ? '创建账号' : '欢迎回来'}
			</h1>
			<p class="text-sm text-zinc-500 mb-6">
				{isForgot ? '通过注册邮箱验证码重置登录密码' : '登录以管理战队、报名参赛或创建赛事'}
			</p>

			{#if !isForgot}
				<div class="grid grid-cols-2 rounded-lg bg-zinc-100 p-1 mb-5" role="tablist" aria-label="登录或注册">
					<button
						type="button"
						role="tab"
						aria-selected={!isRegister}
						onclick={() => setMode(false)}
						class="py-2 rounded-md text-sm font-semibold transition-all duration-150 {!isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-900'}"
					>
						登录
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={isRegister}
						onclick={() => setMode(true)}
						class="py-2 rounded-md text-sm font-semibold transition-all duration-150 {isRegister ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500 hover:text-zinc-900'}"
					>
						注册
					</button>
				</div>
			{/if}

			{#if error}
				<div role="alert" aria-live="assertive" class="rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm px-3.5 py-2.5 mb-4 font-medium">{error}</div>
			{/if}
			{#if resetMessage}
				<div role="status" aria-live="polite" class="rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-800 text-sm px-3.5 py-2.5 mb-4 font-medium">{resetMessage}</div>
			{/if}
			{#if registered}
				<div role="status" aria-live="polite" class="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-3.5 py-2.5 mb-4 font-medium">注册成功，正在进入平台…</div>
			{/if}

			{#if isForgot}
				{#if resetStep === 'email'}
					<form onsubmit={(e) => { e.preventDefault(); sendResetOtp(); }} class="space-y-4" novalidate>
						<div>
							<Label for="reset-email">注册邮箱</Label>
							<Input id="reset-email" name="email" type="email" bind:value={email} autocomplete="email" placeholder="请输入注册时使用的邮箱" class="md:px-4 md:py-3" />
						</div>
						<Button type="submit" disabled={loading} en="Send Code" class="w-full md:px-6 md:py-3">
							{loading ? '发送中...' : '发送验证码 →'}
						</Button>
					</form>
				{:else}
					<form onsubmit={(e) => { e.preventDefault(); confirmResetPassword(); }} class="space-y-4" novalidate>
						<div class="text-xs font-bold text-neutral-500">
							目标邮箱：<span class="text-black">{email}</span>
						</div>
						<div>
							<Label for="reset-otp">6 位验证码</Label>
							<Input id="reset-otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" bind:value={resetOtp} placeholder="请输入邮件中的验证码" class="md:px-4 md:py-3 tracking-widest tabular-nums" />
						</div>
						<div>
							<Label for="reset-password">新密码</Label>
							<div class="relative">
								<Input id="reset-password" name="password" type={showPassword ? 'text' : 'password'} bind:value={password}
									autocomplete="new-password"
									placeholder="至少 8 位，含字母和数字" class="md:px-4 md:py-3 pr-11" />
								<button
									type="button"
									onclick={() => (showPassword = !showPassword)}
									aria-label={showPassword ? '隐藏密码' : '显示密码'}
									class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center text-neutral-500 hover:text-black transition-colors duration-150"
								>
									{#if showPassword}
										<EyeOff size={16} class="shrink-0" aria-hidden="true" />
									{:else}
										<Eye size={16} class="shrink-0" aria-hidden="true" />
									{/if}
								</button>
							</div>
							<ul class="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs font-bold" aria-live="polite">
								<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwLen ? 'text-black' : 'text-neutral-400'}">
									<Check size={12} class="shrink-0 {pwLen ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
									至少 8 位
								</li>
								<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwLetter ? 'text-black' : 'text-neutral-400'}">
									<Check size={12} class="shrink-0 {pwLetter ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
									包含字母
								</li>
								<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwDigit ? 'text-black' : 'text-neutral-400'}">
									<Check size={12} class="shrink-0 {pwDigit ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
									包含数字
								</li>
							</ul>
						</div>
						<Button type="submit" disabled={loading} en="Reset" class="w-full md:px-6 md:py-3">
							{loading ? '重置中...' : '确认重置密码 →'}
						</Button>
						<div class="flex items-center justify-between text-xs font-bold pt-1">
							<button type="button" onclick={() => { resetStep = 'email'; error = ''; }} class="text-neutral-500 hover:text-black">更换邮箱</button>
							<button
								type="button"
								onclick={sendResetOtp}
								disabled={loading || resendCooldown > 0}
								class="text-black border-b border-black hover:text-accent hover:border-accent disabled:text-neutral-400 disabled:border-neutral-300 disabled:cursor-not-allowed transition-colors duration-150"
							>
								{resendCooldown > 0 ? `重新发送 (${resendCooldown}s)` : '重新发送验证码'}
							</button>
						</div>
					</form>
				{/if}

				<div class="mt-6 pt-4 border-t border-black/20 text-center text-sm">
					<button type="button" onclick={backToLogin} class="font-bold text-black border-b border-black hover:text-accent hover:border-accent transition-colors duration-150">← 返回登录</button>
				</div>
			{:else}
			<form onsubmit={(e) => { e.preventDefault(); submit(); }} class="space-y-4" novalidate>
				{#if isRegister}
					<div>
						<Label>选择身份</Label>
						<div class="space-y-2">
							{#each roleOptions as opt}
								<label
									class="flex items-start gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition-all duration-150 {regRole === opt.value ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900' : 'border-zinc-200 bg-white hover:border-zinc-300'}"
								>
									<input type="radio" name="role" value={opt.value} bind:group={regRole} class="mt-0.5 accent-zinc-950" />
									<div class="min-w-0">
										<div class="text-sm font-semibold text-zinc-950 leading-snug">{opt.label}</div>
										<div class="text-xs text-zinc-500 leading-snug mt-0.5">{opt.desc}</div>
									</div>
								</label>
							{/each}
						</div>
					</div>
					<div>
						<Label for="name">昵称</Label>
						<Input id="name" name="name" type="text" bind:value={name} autocomplete="nickname" class="md:px-4 md:py-3" />
					</div>
				{/if}
				<div>
					<Label for="email">邮箱</Label>
					<Input id="email" name="email" type="email" bind:value={email} autocomplete="email" class="md:px-4 md:py-3" />
				</div>
				<div>
					<div class="flex items-center justify-between mb-1">
						<Label for="password" class="mb-0">密码</Label>
						{#if !isRegister}
							<button type="button" onclick={openForgot} class="text-xs font-bold text-neutral-500 hover:text-accent transition-colors duration-150">忘记密码？</button>
						{/if}
					</div>
					<div class="relative">
						<Input id="password" name="password" type={showPassword ? 'text' : 'password'} bind:value={password}
							autocomplete={isRegister ? 'new-password' : 'current-password'}
							placeholder={isRegister ? '至少 8 位，含字母和数字' : ''} class="md:px-4 md:py-3 pr-11" />
						<button
							type="button"
							onclick={() => (showPassword = !showPassword)}
							aria-label={showPassword ? '隐藏密码' : '显示密码'}
							class="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center text-neutral-500 hover:text-black transition-colors duration-150"
						>
							{#if showPassword}
								<EyeOff size={16} class="shrink-0" aria-hidden="true" />
							{:else}
								<Eye size={16} class="shrink-0" aria-hidden="true" />
							{/if}
						</button>
					</div>
					{#if isRegister}
						<ul class="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs font-bold" aria-live="polite">
							<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwLen ? 'text-black' : 'text-neutral-400'}">
								<Check size={12} class="shrink-0 {pwLen ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
								至少 8 位
							</li>
							<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwLetter ? 'text-black' : 'text-neutral-400'}">
								<Check size={12} class="shrink-0 {pwLetter ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
								包含字母
							</li>
							<li class="inline-flex items-center gap-1 transition-colors duration-150 {pwDigit ? 'text-black' : 'text-neutral-400'}">
								<Check size={12} class="shrink-0 {pwDigit ? 'text-accent' : 'text-neutral-300'}" aria-hidden="true" />
								包含数字
							</li>
						</ul>
					{/if}
				</div>
				<Button type="submit" disabled={loading} en={isRegister ? 'Register' : 'Sign In'} class="w-full md:px-6 md:py-3">
					{loading ? (isRegister ? '注册中...' : '登录中...') : (isRegister ? '注册 →' : '登录 →')}
				</Button>
			</form>

			<div class="mt-6 pt-4 border-t border-zinc-200 text-center text-sm">
				{#if isRegister}
					<span class="text-zinc-500">已有账号？</span>
					<button type="button" onclick={toggleMode} class="font-semibold text-zinc-950 hover:text-red-600 transition-colors">去登录 →</button>
				{:else}
					<span class="text-zinc-500">没有账号？</span>
					<button type="button" onclick={toggleMode} class="font-semibold text-zinc-950 hover:text-red-600 transition-colors">去注册 →</button>
				{/if}
			</div>
			{/if}
		</div>
	</div>
</div>