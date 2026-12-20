<script lang="ts">
	import CameraIcon from "phosphor-svelte/lib/CameraIcon";
	import EyesIcon from "phosphor-svelte/lib/EyesIcon";
	import GlobeStandIcon from "phosphor-svelte/lib/GlobeStandIcon";
	import HeartbeatIcon from "phosphor-svelte/lib/HeartbeatIcon";
	import HouseIcon from "phosphor-svelte/lib/HouseIcon";
	import SyringeIcon from "phosphor-svelte/lib/SyringeIcon";
	import UsersIcon from "phosphor-svelte/lib/UsersIcon";
	import UsersThreeIcon from "phosphor-svelte/lib/UsersThreeIcon";
	import type { Snippet } from "svelte";

	import { childSafetyReportShown } from "#lib/components/report/child-safety.ts";
	import ChildSafetyReportButton from "#lib/components/report/ChildSafetyReportButton.svelte";
	import ReportSheet from "#lib/components/report/ReportSheet.svelte";
	import { t } from "#lib/i18n/index.ts";
	import {
		acceptNSFWPics,
		ethnicities,
		healthPracticeLabels,
		hivStatusLabels,
		lookingForAfterLabel,
		meetAt as meetAtLabels,
		relationshipStatuses,
		tribes,
		tribesAfterLabel,
		vaccines as vaccineLabels,
	} from "#lib/model/users/profiles.ts";
	import AboutMe from "./AboutMe.svelte";
	import CreationEstimate from "./CreationEstimate.svelte";
	import Distance from "./Distance.svelte";
	import Genders from "./fields/GendersPronouns.svelte";
	import HivStatusIcon from "./fields/HivStatusIcon.svelte";
	import LastTested from "./fields/LastTested.svelte";
	import LookupField from "./fields/LookupField.svelte";
	import Socials from "./fields/Socials.svelte";
	import Height from "./HeightWeightBodyType.svelte";
	import NewBadge from "./NewBadge.svelte";
	import OnlineStatus from "./OnlineStatus.svelte";
	import type { ProfileState } from "./profile-state.svelte";
	import ProfileSection from "./ProfileSection.svelte";
	import ProfileSharedAlbums from "./ProfileSharedAlbums.svelte";
	import ProfileSummary from "./ProfileSummary.svelte";
	import ProfileTags from "./ProfileTags.svelte";
	import ProfileRightNowPost from "./right-now-post/ProfileRightNowPost.svelte";
	import RightNowBadge from "./RightNowBadge.svelte";
	import SexualPosition from "./SexualPosition.svelte";
	import TravelPlans from "./TravelPlans.svelte";

	let {
		profileState,
		actions,
	}: { profileState: ProfileState; actions?: Snippet } = $props();

	const profile = $derived(profileState.profile);
	const ourProfile = $derived(profileState.isOurProfile);

	let childSafetyReportOpen = $state(false);
</script>

{#if profile}
	{@const {
		displayName,
		age,
		onlineUntil,
		seen,
		isVisiting,
		distance,
		rightNow,
		isNew,
		sexualPosition,
		height,
		weight,
		bodyType,
		profileTags,
		aboutMe,
		genders,
		pronouns,
		ethnicity,
		relationshipStatus,
		grindrTribes,
		tribesImInto,
		lookingFor,
		meetAt,
		nsfw,
		hivStatus,
		lastTestedDate: lastTestedDateValue,
		vaccines,
		sexualHealth: sexualHealthValue,
		socialNetworks,
		travelPlans,
	} = profile}
	<div
		class={[
			"flex flex-col p-4",
			{
				"pb-24": ourProfile || !!actions,
				"pb-40": !ourProfile && !actions,
			},
		]}
	>
		<ProfileSummary
			headline={{ displayName, age }}
			featured={!!actions}
			{actions}
		>
			{#snippet status()}
				<OnlineStatus
					onlineUntil={onlineUntil ?? null}
					{seen}
					self={ourProfile}
					{isVisiting}
				/>
				<Distance {distance} />
				<RightNowBadge status={rightNow} />
				<NewBadge {isNew} />
			{/snippet}
		</ProfileSummary>
		{#if sexualPosition !== null || height !== null || weight !== null || bodyType !== null}
			<div
				class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"
			>
				{#if sexualPosition !== null && sexualPosition !== undefined}
					<SexualPosition {sexualPosition} />
				{/if}
				<Height {height} {weight} {bodyType} />
			</div>
		{/if}
		{#if !ourProfile && childSafetyReportShown()}
			<ChildSafetyReportButton
				class="mt-4"
				onclick={() => (childSafetyReportOpen = true)}
			/>
			<ReportSheet
				bind:open={childSafetyReportOpen}
				target={{ kind: "profile", profileId: profile.profileId }}
				initialReason="UNDERAGE"
			/>
		{/if}
		{#if profileState.rightNowPost !== null}
			<ProfileRightNowPost
				post={profileState.rightNowPost}
				own={ourProfile}
				{displayName}
				onlineUntil={onlineUntil ?? null}
				distance={distance ?? undefined}
			/>
		{/if}
		<ProfileTags tags={profileTags} />
		{#if aboutMe !== null}
			<AboutMe>{aboutMe}</AboutMe>
		{/if}
		{#if actions && !ourProfile}
			{#key profileState.profileId}
				<ProfileSharedAlbums
					profileId={profileState.profileId}
					ourProfileId={profileState.ourProfileId}
				/>
			{/key}
		{/if}
		<ProfileSection title={t("common.profileSections.stats")}>
			<Genders {genders} {pronouns} />
			<LookupField
				icon={UsersThreeIcon}
				value={grindrTribes}
				options={tribes}
			/>
			<LookupField
				icon={GlobeStandIcon}
				value={ethnicity}
				options={ethnicities}
			/>
			<LookupField
				icon={UsersIcon}
				value={relationshipStatus}
				options={relationshipStatuses}
			/>
		</ProfileSection>
		<ProfileSection title={t("common.profileSections.expectations")}>
			<LookupField
				icon={UsersThreeIcon}
				label={t("profile.fields.imInto")}
				value={tribesImInto}
				options={tribesAfterLabel}
			/>
			<LookupField
				icon={EyesIcon}
				weight="fill"
				label={t("profile.fields.lookingFor")}
				value={lookingFor}
				options={lookingForAfterLabel}
			/>
			<LookupField
				icon={HouseIcon}
				label={t("profile.fields.meetAt")}
				value={meetAt}
				options={meetAtLabels}
			/>
			<LookupField
				icon={CameraIcon}
				label={t("profile.fields.acceptNsfwPics")}
				value={nsfw}
				options={acceptNSFWPics}
			/>
		</ProfileSection>
		<ProfileSection title={t("common.profileSections.health")}>
			<LookupField
				icon={HivStatusIcon}
				label={t("profile.fields.hivStatus")}
				value={hivStatus}
				options={hivStatusLabels}
			/>
			<LastTested lastTestedDate={lastTestedDateValue} />
			<LookupField
				icon={SyringeIcon}
				label={t("profile.fields.vaccinatedFor")}
				value={vaccines}
				options={vaccineLabels}
			/>
			<LookupField
				icon={HeartbeatIcon}
				label={t("common.profileFields.healthPractices")}
				value={sexualHealthValue}
				options={healthPracticeLabels}
			/>
		</ProfileSection>
		{#if (travelPlans ?? []).length > 0}
			<ProfileSection title={t("profile.travel.title")}>
				<TravelPlans plans={travelPlans ?? []} own={ourProfile} />
			</ProfileSection>
		{/if}
		<ProfileSection title={t("common.profileSections.socials")}>
			<Socials socials={socialNetworks} />
		</ProfileSection>
		<p
			data-slot="profile-id"
			class="mt-6 text-xs text-muted-foreground tabular-nums select-text"
		>
			{t("common.profileList.profileId", {
				id: String(profileState.profileId),
			})}
		</p>
		<CreationEstimate profileId={profileState.profileId} />
	</div>
{/if}
