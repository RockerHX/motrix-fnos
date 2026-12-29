<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from "vue";
import { NAlert, NButton, NForm, NFormItem, NInput, NInputNumber, NModal, NSelect, NSpace, NText, useMessage, type InputInst } from "naive-ui";
import { getErrorMessage } from "../../../app/utils/errors";
import { useI18n } from "../../../i18n";
import { useAuthStore } from "../stores/authStore";

const authStore = useAuthStore();
const message = useMessage();
const { t } = useI18n();
const showPasswordModal = ref(false);
const passwordInput = ref<InputInst | null>(null);
const passwordError = ref("");
const passwordForm = reactive({ currentPassword: "", newPassword: "", confirmPassword: "" });
const selectedDuration = ref<number | "custom">(12 * 60 * 60);
const customDays = ref<number | null>(8);
const isSavingDuration = ref(false);
const canManage = computed(() => authStore.authenticated);
const durationOptions = [
  { label: t("auth.security.duration12Hours"), value: 12 * 60 * 60 },
  { label: t("auth.security.duration24Hours"), value: 24 * 60 * 60 },
  { label: t("auth.security.duration2Days"), value: 2 * 24 * 60 * 60 },
  { label: t("auth.security.duration4Days"), value: 4 * 24 * 60 * 60 },
  { label: t("auth.security.duration7Days"), value: 7 * 24 * 60 * 60 },
  { label: t("auth.security.durationCustom"), value: "custom" as const },
];
const longDurationSelected = computed(() =>
  selectedDuration.value === "custom" || selectedDuration.value > 12 * 60 * 60,
);
const securityModalStyle = {
  width: "min(520px, calc(100vw - 32px))",
  maxWidth: "calc(100vw - 32px)",
};

watch(
  () => authStore.sessionDurationSeconds,
  (value) => {
    if (value > 7 * 24 * 60 * 60) {
      selectedDuration.value = "custom";
      customDays.value = value / (24 * 60 * 60);
    } else {
      selectedDuration.value = value;
    }
  },
  { immediate: true },
);

async function selectSessionDuration(value: number | string) {
  if (value === "custom") {
    selectedDuration.value = "custom";
    return;
  }
  if (typeof value !== "number") return;
  selectedDuration.value = value;
  await saveSessionDuration(value);
}

async function saveCustomSessionDuration() {
  if (customDays.value === null || customDays.value < 8 || customDays.value > 30) return;
  await saveSessionDuration(customDays.value * 24 * 60 * 60);
}

async function saveSessionDuration(value: number) {
  isSavingDuration.value = true;
  try {
    await authStore.updateSessionDuration(value);
    message.success(t("auth.security.durationSaved"));
  } catch (error) {
    message.error(getErrorMessage(error, t("auth.security.operationFailed")));
  } finally {
    isSavingDuration.value = false;
  }
}

function openPasswordModal() {
  if (!canManage.value) return;
  resetPasswordForm();
  showPasswordModal.value = true;
  void focusInput(passwordInput);
}

async function submitPasswordChange() {
  passwordError.value = validatePasswordChange();
  if (passwordError.value) {
    await focusInput(passwordInput);
    return;
  }
  try {
    await authStore.changePassword({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword,
    });
    message.success(t("auth.security.passwordChanged"));
    showPasswordModal.value = false;
    resetPasswordForm();
  } catch (error) {
    passwordError.value = getErrorMessage(error, t("auth.security.operationFailed"));
    await focusInput(passwordInput);
  }
}

function validatePasswordChange() {
  if (!passwordForm.currentPassword || !passwordForm.newPassword) return t("auth.passwordRequired");
  const charCount = Array.from(passwordForm.newPassword).length;
  const byteCount = new TextEncoder().encode(passwordForm.newPassword).length;
  if (charCount < 8 || charCount > 128 || byteCount > 512) return t("auth.passwordLength");
  if (passwordForm.newPassword !== passwordForm.confirmPassword) return t("auth.passwordMismatch");
  return "";
}

function resetPasswordForm() {
  passwordForm.currentPassword = "";
  passwordForm.newPassword = "";
  passwordForm.confirmPassword = "";
  passwordError.value = "";
}

async function focusInput(target: typeof passwordInput) {
  await nextTick();
  target.value?.focus();
}
</script>

<template>
  <section class="auth-security" data-test="web-auth-settings">
    <div class="auth-security-heading">
      <div>
        <h3>{{ t("auth.security.title") }}</h3>
        <NText depth="3">{{ t("auth.security.description") }}</NText>
      </div>
      <NText type="success">{{ t("auth.security.enabled") }}</NText>
    </div>

    <NAlert v-if="!canManage" type="info" :bordered="false">
      {{ t("auth.security.adminRequired") }}
    </NAlert>

    <div class="auth-security-row">
      <div>
        <strong>{{ t("auth.security.password") }}</strong>
        <p>{{ t("auth.security.passwordHelp") }}</p>
      </div>
      <NButton :disabled="!canManage" @click="openPasswordModal">{{ t("auth.security.changePassword") }}</NButton>
    </div>

    <div class="auth-security-row auth-security-duration">
      <div>
        <strong>{{ t("auth.security.sessionDuration") }}</strong>
        <p>{{ t("auth.security.sessionDurationHelp") }}</p>
      </div>
      <div class="auth-security-duration-controls">
        <NSelect
          :value="selectedDuration"
          :options="durationOptions"
          :disabled="!canManage || isSavingDuration"
          @update:value="selectSessionDuration"
        />
        <template v-if="selectedDuration === 'custom'">
          <NInputNumber class="auth-security-days" v-model:value="customDays" :min="8" :max="30" :precision="0" :disabled="!canManage || isSavingDuration" />
          <NButton :disabled="!canManage || isSavingDuration" :loading="isSavingDuration" @click="saveCustomSessionDuration">
            {{ t("common.save") }}
          </NButton>
        </template>
      </div>
    </div>
    <NAlert v-if="longDurationSelected" type="warning" :bordered="false">
      {{ t("auth.security.longDurationWarning") }}
    </NAlert>

    <NModal
      v-model:show="showPasswordModal"
      preset="card"
      class="auth-security-modal"
      :style="securityModalStyle"
      :title="t('auth.security.changePassword')"
      :mask-closable="!authStore.isSubmitting"
      :closable="!authStore.isSubmitting"
      @after-leave="resetPasswordForm"
    >
      <NForm @submit.prevent="submitPasswordChange">
        <NAlert v-if="passwordError" type="error" data-test="password-error">{{ passwordError }}</NAlert>
        <NFormItem :label="t('auth.security.currentPassword')">
          <NInput
            ref="passwordInput"
            v-model:value="passwordForm.currentPassword"
            type="password"
            :input-props="{ autocomplete: 'current-password' }"
          />
        </NFormItem>
        <NFormItem :label="t('auth.security.newPassword')">
          <NInput v-model:value="passwordForm.newPassword" type="password" :input-props="{ autocomplete: 'new-password' }" />
        </NFormItem>
        <NFormItem :label="t('auth.passwordConfirm')">
          <NInput v-model:value="passwordForm.confirmPassword" type="password" :input-props="{ autocomplete: 'new-password' }" />
        </NFormItem>
        <NSpace justify="end">
          <NButton :disabled="authStore.isSubmitting" @click="showPasswordModal = false">{{ t("common.cancel") }}</NButton>
          <NButton type="primary" attr-type="submit" :loading="authStore.isSubmitting">
            {{ t("common.save") }}
          </NButton>
        </NSpace>
      </NForm>
    </NModal>

  </section>
</template>

<style scoped src="./WebAuthSettings.css"></style>
