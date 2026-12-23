import { useEffect, useState } from "react";
import Parse from "parse";
import { useDispatch } from "react-redux";
import axios from "axios";
import { NavLink, useNavigate, useLocation } from "react-router";
import ModalUi from "../primitives/ModalUi";
import {
  emailRegex,
} from "../constant/const";
import Alert from "../primitives/Alert";
import { appInfo } from "../constant/appinfo";
import { applySavedTheme } from "../utils/theme";
import { fetchAppInfo } from "../redux/reducers/infoReducer";
import { showTenant } from "../redux/reducers/ShowTenant";
import { getAppLogo } from "../constant/utils/tenantDownloads.js";
import {
  saveLanguageInLocal,
  usertimezone
} from "../constant/utils/coreConstants.js";
import Loader from "../primitives/Loader";
import { useTranslation } from "react-i18next";
import SelectLanguage from "../components/pdf/SelectLanguage";
import useOtpLockout, { recordOtpLockout } from "../hook/useOtpLockout";

function Login() {
  const appName =
    "OpenSign™";
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [state, setState] = useState({
    email: "",
    password: "",
    alertType: "success",
    alertMsg: "",
    passwordVisible: false,
    loading: false,
    thirdpartyLoader: false,
    contactBookOtp: "",
    contactBookOtpError: "",
    contactBookOtpVerified: false,
  });
  const contactBookOtpLocked = useOtpLockout(state.email);
  const [userDetails, setUserDetails] = useState({
    Company: "",
    Destination: ""
  });
  const [isModal, setIsModal] = useState(false);
  const [image, setImage] = useState();
  const [errMsg, setErrMsg] = useState();
  useEffect(() => {
    handleUserExist();
    // eslint-disable-next-line
  }, []);

  const handleUserExist = async () => {
    checkUserExt();
  };


  const setLocalVar = (user) => {
    localStorage.setItem("accesstoken", user.sessionToken);
    localStorage.setItem("UserInformation", JSON.stringify(user));
    localStorage.setItem("userEmail", user.email);
    if (user.ProfilePic) {
      localStorage.setItem("profileImg", user.ProfilePic);
    } else {
      localStorage.setItem("profileImg", "");
    }
  };

  const showToast = (type, msg) => {
    setState((prev) => ({
      ...prev,
      loading: false,
      alertType: type,
      alertMsg: msg
    }));
    setTimeout(() => setState((prev) => ({ ...prev, alertMsg: "" })), 2000);
  };

  const checkUserExt = async () => {
    const app = await getAppLogo();
    if (app?.error === "invalid_json") {
      setErrMsg(t("server-down", { appName: appName }));
    } else if (
      app?.user === "not_exist"
    ) {
      navigate("/addadmin");
    }
    if (app?.logo) {
      setImage(app?.logo);
    } else {
      setImage(appInfo?.applogo || undefined);
    }
    dispatch(fetchAppInfo());
    if (localStorage.getItem("accesstoken")) {
      setState({ ...state, loading: true });
      GetLoginData();
    }
  };
  const handleChange = (event) => {
    let { name, value } = event.target;
    if (name === "email") {
      value = value?.toLowerCase()?.replace(/\s/g, "");
    }
    setState({ ...state, [name]: value });
  };

  const handleLogin = async (
  ) => {
    const email = state?.email
    const password = state?.password

    if (!email || !password) {
      return;
    }
    localStorage.removeItem("accesstoken");
    try {
      setState({ ...state, loading: true });
      localStorage.setItem("appLogo", appInfo.applogo);
      const _user = await Parse.Cloud.run("loginuser", { email, password });
      if (!_user) {
        setState({ ...state, loading: false });
        return;
      }
      // Get extended user data (including 2FA status) using cloud function
      try {
        if (_user?.contactBookSignupPending) {
          await Parse.User.become(_user.sessionToken);
          setLocalVar(_user);
          setUserDetails({ Company: "", Destination: "" });
          setIsModal(true);
          setState((prev) => ({
            ...prev,
            loading: false,
            contactBookOtp: "",
            contactBookOtpVerified: false
          }));
          return;
        }
        await Parse.User.become(_user.sessionToken);
        setLocalVar(_user);
        await continueLoginFlow();
      } catch (error) {
        console.error("Error checking 2FA status:", error);
        showToast("danger", t("something-went-wrong-mssg"));
      }
    } catch (error) {
      console.error("Error while logging in user", error);
      setState((prev) => ({ ...prev, loading: false }));
      if (recordOtpLockout(state.email, error)) {
        showToast("danger", t("otp-locked"));
      } else if (error?.code === 1001) {
        showToast("danger", t("action-prohibited"));
      } else {
        showToast("danger", t("invalid-username-password-region"));
      }
    }
  };

  const verifyContactBookOtp = async (event) => {
    event.preventDefault();
    if (!state.contactBookOtp) {
      showToast("warning", t("verification-code-required"));
      return;
    }
    try {
      setThirdpartyLoader(true);
      await Parse.Cloud.run("verifycontactbookotp", {
        otp: state.contactBookOtp
      });
      setState((prev) => ({
        ...prev,
        contactBookOtpVerified: true,
        contactBookOtp: "",
        contactBookOtpError: ""
      }));
    } catch (error) {
      const isOtpLocked = recordOtpLockout(state.email, error);
      setState((prev) => ({
        ...prev,
        contactBookOtpError: isOtpLocked
          ? ""
          : error.message || t("verification-code-invalid")
      }));
      if (!isOtpLocked) {
        showToast("danger", error.message || t("verification-code-invalid"));
      }
    } finally {
      setThirdpartyLoader(false);
    }
  };

  const resendContactBookOtp = async () => {
    try {
      setThirdpartyLoader(true);
      await Parse.Cloud.run("sendcontactbookotp");
      showToast("success", t("guest-email-alert"));
    } catch (error) {
      const isOtpLocked = recordOtpLockout(state.email, error);
      setState((prev) => ({
        ...prev,
        contactBookOtpError: isOtpLocked ? "" : error.message || ""
      }));
      if (!isOtpLocked) {
        showToast("danger", error.message || t("something-went-wrong-mssg"));
      }
    } finally {
      setThirdpartyLoader(false);
    }
  };
  const handleLoginBtn = async (event) => {
    event.preventDefault();
    if (!state.email || !state.email.trim()) {
      alert(t("input-required"));
      return;
    }
    if (state.email.includes("@") && !emailRegex.test(state.email)) {
      alert(t("valid-email-alert"));
      return;
    }
    await handleLogin();
  };

  const setThirdpartyLoader = (value) => {
    setState((prev) => ({ ...prev, thirdpartyLoader: value }));
  };

  const thirdpartyLoginfn = async (sessionToken) => {
    const baseUrl = localStorage.getItem("baseUrl");
    const parseAppId = localStorage.getItem("parseAppId");
    const res = await axios.get(baseUrl + "users/me", {
      headers: {
        "X-Parse-Session-Token": sessionToken,
        "X-Parse-Application-Id": parseAppId
      }
    });
    await Parse.User.become(sessionToken).then(() => {
      window.localStorage.setItem("accesstoken", sessionToken);
    });
    if (res.data) {
      let _user = res.data;
      setLocalVar(_user);
      // Check extended class user role and tenentId
      try {
        const userSettings = appInfo.settings;
        const extUser = await Parse.Cloud.run("getUserDetails");
        if (extUser) {
          const IsDisabled = extUser?.get("IsDisabled") || false;
          if (!IsDisabled) {
            const userRole = extUser?.get("UserRole");
            const menu =
              userRole && userSettings.find((menu) => menu.role === userRole);
            if (menu) {
              const _currentRole = userRole;
              const redirectUrl =
                location?.state?.from || `/${menu.pageType}/${menu.pageId}`;
              const _role = _currentRole.replace("contracts_", "");
              const extInfo = JSON.parse(JSON.stringify(extUser));
              applySavedTheme(extUser?.get("Theme"));
              localStorage.setItem("_user_role", _role);
              localStorage.setItem("Extand_Class", JSON.stringify([extUser]));
              localStorage.setItem("userEmail", extInfo?.Email);
              localStorage.setItem("username", extInfo?.Name);
              if (extInfo?.TenantId) {
                const tenant = {
                  Id: extInfo?.TenantId?.objectId || "",
                  Name: extInfo?.TenantId?.TenantName || ""
                };
                localStorage.setItem("TenantId", tenant?.Id);
                dispatch(showTenant(tenant?.Name));
                localStorage.setItem("TenantName", tenant?.Name);
              }
              localStorage.setItem("PageLanding", menu.pageId);
              localStorage.setItem("defaultmenuid", menu.menuId);
              localStorage.setItem("pageType", menu.pageType);
                navigate(redirectUrl);
            } else {
              showToast("danger", t("role-not-found"));
              logOutUser();
            }
          } else {
            showToast("danger", t("do-not-access-contact-admin"));
            logOutUser();
          }
        } else {
          showToast("danger", t("user-not-found"));
          logOutUser();
        }
      } catch (error) {
        console.error("err in fetching extUser", error);
        showToast("danger", `${error?.message || t("something-went-wrong-mssg")}`);
        const payload = { sessionToken: _user?.sessionToken };
        if (payload.sessionToken) handleSubmitbtn(payload);
      } finally {
        setThirdpartyLoader(false);
      }
    }
  };

  const GetLoginData = async () => {
    setState({ ...state, loading: true });
    try {
      const user = await Parse.User.become(localStorage.getItem("accesstoken"));
      const _user = user.toJSON();
      setLocalVar(_user);
      const userSettings = appInfo.settings;
      const extUser = await Parse.Cloud.run("getUserDetails");
      if (extUser) {
        const IsDisabled = extUser?.get("IsDisabled") || false;
        if (!IsDisabled) {
          const userRole = extUser.get("UserRole");
          const _currentRole = userRole;
          const menu =
            userRole && userSettings.find((menu) => menu.role === userRole);
          if (menu) {
            const extInfo = JSON.parse(JSON.stringify(extUser));
            const _role = _currentRole.replace("contracts_", "");
            applySavedTheme(extUser?.get("Theme"));
            localStorage.setItem("_user_role", _role);
            const redirectUrl =
              location?.state?.from || `/${menu.pageType}/${menu.pageId}`;
            localStorage.setItem("Extand_Class", JSON.stringify([extUser]));
            localStorage.setItem("userEmail", extInfo.Email);
            localStorage.setItem("username", extInfo.Name);
            if (extInfo?.TenantId) {
              const tenant = {
                Id: extInfo?.TenantId?.objectId || "",
                Name: extInfo?.TenantId?.TenantName || ""
              };
              localStorage.setItem("TenantId", tenant?.Id);
              dispatch(showTenant(tenant?.Name));
              localStorage.setItem("TenantName", tenant?.Name);
            }
            localStorage.setItem("PageLanding", menu.pageId);
            localStorage.setItem("defaultmenuid", menu.menuId);
            localStorage.setItem("pageType", menu.pageType);
              navigate(redirectUrl);
          } else {
            setState({ ...state, loading: false });
            logOutUser();
          }
        } else {
          showToast("danger", t("do-not-access-contact-admin"));
          logOutUser();
        }
      } else {
        showToast("danger", t("user-not-found"));
        logOutUser();
      }
    } catch (error) {
      showToast("danger", t("something-went-wrong-mssg"));
      console.log("err", error);
    }
  };

  const togglePasswordVisibility = () => {
    setState({ ...state, passwordVisible: !state.passwordVisible });
  };


  const handleSubmitbtn = async (e) => {
    // Also called from the recovery path, which has no DOM event.
    e?.preventDefault?.();
    if (!state.contactBookOtpVerified) {
      showToast("warning", t("verification-code-required"));
      return;
    }
    if (userDetails.Destination && userDetails.Company) {
      setThirdpartyLoader(true);
      const payload = { sessionToken: localStorage.getItem("accesstoken") };
      const userInformation = JSON.parse(
        localStorage.getItem("UserInformation")
      );
      if (payload && payload.sessionToken) {
        const params = {
          userDetails: {
            name: userInformation.name,
            email: userInformation.email,
            phone: userInformation?.phone || "",
            role: "contracts_User",
            company: userDetails.Company,
            jobTitle: userDetails.Destination,
            timezone: usertimezone
          }
        };
        const userSignUp = await Parse.Cloud.run("usersignup", params);
        if (userSignUp && userSignUp.sessionToken) {
          const LocalUserDetails = {
            name: userInformation.name,
            email: userInformation.email,
            phone: userInformation?.phone || "",
            company: userDetails.Company,
            jobTitle: userDetails.Destination
          };
          localStorage.setItem("userDetails", JSON.stringify(LocalUserDetails));
          thirdpartyLoginfn(userSignUp.sessionToken);
        } else {
          alert(userSignUp?.message || t("something-went-wrong-mssg"));
        }
      } else {
        alert(t("something-went-wrong-mssg"));
      }
    } else {
      showToast("warning", t("fill-required-details!"));
    }
  };

  const logOutUser = async () => {
    setIsModal(false);
    try {
      await Parse.User.logOut();
    } catch (err) {
      console.log("Err while logging out", err);
    }
    let appdata = localStorage.getItem("userSettings");
    let applogo = localStorage.getItem("appLogo");
    let defaultmenuid = localStorage.getItem("defaultmenuid");
    let PageLanding = localStorage.getItem("PageLanding");
    let baseUrl = localStorage.getItem("baseUrl");
    let appid = localStorage.getItem("parseAppId");
    let favicon = localStorage.getItem("favicon");

    localStorage.clear();
    saveLanguageInLocal(i18n);

    localStorage.setItem("appLogo", applogo);
    localStorage.setItem("defaultmenuid", defaultmenuid);
    localStorage.setItem("PageLanding", PageLanding);
    localStorage.setItem("userSettings", appdata);
    localStorage.setItem("baseUrl", baseUrl);
    localStorage.setItem("parseAppId", appid);
    localStorage.setItem("favicon", favicon);
  };

  const continueLoginFlow = async () => {
    try {
      const userSettings = appInfo.settings;
      const extUser = await Parse.Cloud.run("getUserDetails");
      if (extUser) {
        const IsDisabled = extUser?.get("IsDisabled") || false;
        if (!IsDisabled) {
          const userRole = extUser?.get("UserRole");
          const menu =
            userRole && userSettings?.find((menu) => menu.role === userRole);
          if (menu) {
            const _currentRole = userRole;
            const redirectUrl =
              location?.state?.from || `/${menu.pageType}/${menu.pageId}`;
            const _role = _currentRole.replace("contracts_", "");
            localStorage.setItem("_user_role", _role);
            const checkLanguage = extUser?.get("Language");
            if (checkLanguage) {
              checkLanguage && i18n.changeLanguage(checkLanguage);
            }
            applySavedTheme(extUser?.get("Theme"));
            const extInfo = JSON.parse(JSON.stringify(extUser));
            // Continue with storing user data and redirecting
            localStorage.setItem("Extand_Class", JSON.stringify([extUser]));
            localStorage.setItem("userEmail", extInfo.Email);
            localStorage.setItem("username", extInfo.Name);
            if (extInfo?.TenantId) {
              const tenant = {
                Id: extInfo?.TenantId?.objectId || "",
                Name: extInfo?.TenantId?.TenantName || ""
              };
              localStorage.setItem("TenantId", tenant?.Id);
              dispatch(showTenant(tenant?.Name));
              localStorage.setItem("TenantName", tenant?.Name);
            }
            localStorage.setItem("PageLanding", menu.pageId);
            localStorage.setItem("defaultmenuid", menu.menuId);
            localStorage.setItem("pageType", menu.pageType);
              setState({ ...state, loading: false });
              navigate(redirectUrl);
          } else {
            setState({ ...state, loading: false });
            setIsModal(true);
          }
        } else {
          showToast("danger", t("do-not-access-contact-admin"));
          logOutUser();
        }
      } else {
          showToast("danger", t("user-not-found"));
          logOutUser();
      }
    } catch (error) {
      console.error("Error during login flow", error);
      showToast("danger", error.message || t("something-went-wrong-mssg"));
    }
  };

  return errMsg ? (
    <div className="h-screen flex justify-center text-center items-center p-4 text-gray-500 text-base">
      {errMsg}
    </div>
  ) : (
    <>
      {state.loading && (
        <div
          aria-live="assertive"
          className="os-login-loading fixed w-full h-full flex justify-center items-center z-50"
        >
          <Loader />
        </div>
      )}
      {appInfo && appInfo.appId ? (
        <div className="os-login-root">
          <div className="os-login-shell">
            <aside className="os-login-rail" aria-hidden="true">
              <div className="os-rail-copy">
                <h2>
                  <span>{t("sign-documents")}</span>
                  <span>{t("securely-simply")}</span>
                </h2>
                <p>{t("login-hero-description")}</p>
              </div>
              <div className="os-signing-art" aria-hidden="true">
                <div className="os-signing-orbit" />
                <div className="os-signing-back-page" />
                <div className="os-signing-document">
                  <span className="os-document-line os-document-line-short" />
                  <span className="os-document-line os-document-line-medium" />
                  <span className="os-document-line" />
                  <span className="os-document-line" />
                  <span className="os-document-line os-document-line-medium" />
                  <svg
                    className="os-document-signature"
                    viewBox="0 0 160 46"
                    fill="none"
                  >
                    <path
                      d="M8 34c15-3 18-21 25-22 8-1-5 26 2 27 7 1 17-29 22-27 4 2-9 26-2 27 6 1 15-19 21-20 5-1-3 15 3 17 7 2 16-13 24-13 6 0 7 7 15 7 8 0 15-7 24-7"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <div className="os-signing-pen" />
                <div className="os-signing-shield">
                  <svg viewBox="0 0 64 72" fill="none">
                    <path
                      d="M32 4 57 13v20c0 16-10 27-25 35C17 60 7 49 7 33V13L32 4Z"
                      fill="#2F6FDE"
                      stroke="#A9D0FF"
                      strokeWidth="4"
                    />
                    <rect
                      x="23"
                      y="31"
                      width="18"
                      height="15"
                      rx="3"
                      fill="white"
                    />
                    <path
                      d="M27 31v-5a5 5 0 0 1 10 0v5"
                      stroke="white"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                    <circle cx="32" cy="38" r="2" fill="#2F6FDE" />
                  </svg>
                </div>
                <div className="os-signing-check">
                  <i className="fa-solid fa-check" />
                </div>
              </div>
            </aside>
            <div
              aria-labelledby="loginHeading"
              role="region"
              className="os-login-panel"
            >
              <div className="os-login-panel-inner">
                <div className="os-login-brandbar">
                  {image && (
                    <img src={image} className="object-contain" alt="applogo" />
                  )}
                </div>
                <div className="os-login-content-grid">
                  <div className="os-login-form-column">
                    <form onSubmit={handleLoginBtn} aria-label="Login Form">
                      <h1 id="loginHeading">{t("welcome")}</h1>
                      <fieldset>
                        <legend>{t("Login-to-your-account")}</legend>
                        <div
                          id="login-region-panel"
                          className="os-login-fields"
                        >
                          <label className="block text-xs" htmlFor="email">
                            {t("email")}
                          </label>
                          <input
                            id="email"
                            type="text"
                            className="op-input op-input-bordered op-input-sm hover:border-base-content w-full text-xs"
                            name="email"
                            autoComplete="username"
                            value={state.email}
                            onChange={handleChange}
                            required
                            onInvalid={(e) =>
                              e.target.setCustomValidity(t("input-required"))
                            }
                            onInput={(e) => e.target.setCustomValidity("")}
                          />
                          <hr className="my-1 border-none" />
                              <label
                                className="block text-xs"
                                htmlFor="password"
                              >
                                {t("password")}
                              </label>
                              <div className="relative">
                                <input
                                  id="password"
                                  type={
                                    state.passwordVisible ? "text" : "password"
                                  }
                                  className="op-input op-input-bordered op-input-sm hover:border-base-content w-full text-xs"
                                  name="password"
                                  value={state.password}
                                  autoComplete="current-password"
                                  onChange={handleChange}
                                  onInvalid={(e) =>
                                    e.target.setCustomValidity(
                                      t("input-required")
                                    )
                                  }
                                  onInput={(e) =>
                                    e.target.setCustomValidity("")
                                  }
                                  required
                                />
                                <button
                                  type="button"
                                  aria-label={t("toggle-password-visibility")}
                                  className="absolute top-[50%] right-[10px] flex min-h-[44px] min-w-[44px] -translate-y-[50%] items-center justify-center border-0 bg-transparent p-0 text-base-content"
                                  onClick={togglePasswordVisibility}
                                >
                                  {state.passwordVisible ? (
                                    <i className="fa-light fa-eye-slash text-xs pb-1" /> // Close eye icon
                                  ) : (
                                    <i className="fa-light fa-eye text-xs pb-1 " /> // Open eye icon
                                  )}
                                </button>
                              </div>
                            <div className="relative mt-1">
                              <NavLink
                                to="/forgetpassword"
                                className="text-[13px] op-link op-link-primary underline-offset-1 ml-1"
                              >
                                {t("forgot-password")}?
                              </NavLink>
                            </div>
                          <div className="os-login-actions text-center text-xs font-bold">
                            <button
                              type="submit"
                              className="op-btn op-btn-primary"
                              disabled={state.loading || contactBookOtpLocked}
                            >
                              {state.loading ? t("loading") : t("login")}
                            </button>
                          </div>
                        </div>
                      </fieldset>
                    </form>
                  </div>
                </div>
              </div>
              <div className="os-login-language">
                <SelectLanguage />
              </div>
              {state.alertMsg && (
                <Alert type={state.alertType}>{state.alertMsg}</Alert>
              )}
            </div>
          </div>
          <ModalUi
            isOpen={isModal}
            title={
              state.contactBookOtpVerified
                ? t("additional-info")
                : t("verification")
            }
            showClose={false}
          >
            <form className="px-4 py-3 text-base-content">
              {!state.contactBookOtpVerified ? (
                <>
                  <p className="mb-3 text-sm">{t("guest-email-alert")}</p>
                  {contactBookOtpLocked && (
                    <p className="mb-3 text-sm text-error" role="alert">
                      {t("otp-locked")}
                    </p>
                  )}
                  <label
                    htmlFor="ContactBookOtp"
                    className="block text-xs font-semibold"
                  >
                    {t("verification-code")}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    className="op-input op-input-bordered op-input-sm w-full text-xs"
                    id="ContactBookOtp"
                    value={state.contactBookOtp}
                    disabled={contactBookOtpLocked || state.thirdpartyLoader}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        contactBookOtp: e.target.value.replace(/\D/g, ""),
                        contactBookOtpError: ""
                      }))
                    }
                    placeholder={t("enter-verification-code")}
                    required
                  />
                  <div className="mt-4 gap-2 flex flex-row">
                    <button
                      type="button"
                      className="op-btn op-btn-primary"
                      onClick={verifyContactBookOtp}
                      disabled={contactBookOtpLocked || state.thirdpartyLoader}
                    >
                      {t("verify")}
                    </button>
                    <button
                      type="button"
                      className="op-btn op-btn-ghost text-base-content"
                      onClick={resendContactBookOtp}
                      disabled={contactBookOtpLocked || state.thirdpartyLoader}
                    >
                      {t("resend-otp")}
                    </button>
                    <button
                      type="button"
                      className="op-btn op-btn-ghost text-base-content"
                      onClick={logOutUser}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-3">
                    <label
                      htmlFor="Company"
                      style={{ display: "flex" }}
                      className="block text-xs font-semibold"
                    >
                      {t("company")}{" "}
                      <span className="text-[red] text-[13px]">*</span>
                    </label>
                    <input
                      type="text"
                      className="op-input op-input-bordered op-input-sm hover:border-base-content w-full text-xs"
                      id="Company"
                      value={userDetails.Company}
                      onChange={(e) =>
                        setUserDetails({
                          ...userDetails,
                          Company: e.target.value
                        })
                      }
                      onInvalid={(e) =>
                        e.target.setCustomValidity(t("input-required"))
                      }
                      onInput={(e) => e.target.setCustomValidity("")}
                      required
                    />
                  </div>
                  <div className="mb-3">
                    <label
                      htmlFor="JobTitle"
                      style={{ display: "flex" }}
                      className="block text-xs font-semibold"
                    >
                      {t("job-title")}
                      <span className="text-[red] text-[13px]">*</span>
                    </label>
                    <input
                      type="text"
                      className="op-input op-input-bordered op-input-sm hover:border-base-content w-full text-xs"
                      id="JobTitle"
                      value={userDetails.Destination}
                      onChange={(e) =>
                        setUserDetails({
                          ...userDetails,
                          Destination: e.target.value
                        })
                      }
                      onInvalid={(e) =>
                        e.target.setCustomValidity(t("input-required"))
                      }
                      onInput={(e) => e.target.setCustomValidity("")}
                      required
                    />
                  </div>
                  <div className="mt-4 gap-2 flex flex-row">
                    <button
                      type="button"
                      className="op-btn op-btn-primary"
                      onClick={(e) => handleSubmitbtn(e)}
                    >
                      {t("login")}
                    </button>
                    <button
                      type="button"
                      className="op-btn op-btn-ghost text-base-content"
                      onClick={logOutUser}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </>
              )}
            </form>
          </ModalUi>
        </div>
      ) : (
        <div
          aria-live="assertive"
          className="fixed w-full h-full flex justify-center items-center z-50"
        >
          <Loader />
        </div>
      )}
    </>
  );
}
export default Login;
