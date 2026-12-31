<script lang="ts">
	import { Button } from "#lib/components/ui/button/index.ts";
	import { t } from "#lib/i18n/index.ts";
	import { openExternalLink } from "#lib/platform/link-opener.ts";

	const RESET_PAGE = "https://web.grindr.com/forgot-password";
</script>

<div class="m-auto flex w-full max-w-sm flex-col gap-3 px-4">
	<p>{t("auth.passwordReset.officialPage")}</p>
	<Button type="button" onclick={() => openExternalLink(RESET_PAGE)}>
		{t("auth.passwordReset.openOfficialPage")}
	</Button>
	<Button variant="link" href="/auth/sign-in" class="size-fit px-0">
		{t("auth.passwordReset.signIn")}
	</Button>
</div>
