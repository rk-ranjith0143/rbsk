import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { FunctionsHttpError, type Session } from "@supabase/supabase-js";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Clock3,
  Download,
  FilePlus2,
  FileText,
  Hash,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Text,
  Trash2,
  Type,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./supabase";
import type { Json } from "./database.types";

type Role = "admin" | "user";
type FieldType = "text" | "textarea" | "number" | "date" | "select" | "checkbox" | "age" | "india-mobile";

type FormField = {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  calculatedFrom?: string;
  conditionalRules?: Record<string, string[]>;
  defaultValue?: string | boolean | string[];
  defaultLocked?: boolean;
};

type FieldAnswer = string | boolean | string[];

type WorkForm = {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  response_access: "all" | "own";
  fields: FormField[];
  created_at: string;
  updated_at: string;
};

type ChoiceList = {
  id: string;
  owner_id: string;
  name: string;
  options: string[];
  created_at: string;
  updated_at: string;
};

type Submission = {
  id: string;
  form_id: string;
  submitted_by: string;
  data: Record<string, Json>;
  created_at: string;
};

type Profile = {
  id: string;
  email: string;
  role: Role;
  response_access: "all" | "own";
  created_at: string;
};

const fieldTypes: { value: FieldType; label: string; icon: typeof Type }[] = [
  { value: "text", label: "Short answer", icon: Type },
  { value: "india-mobile", label: "India mobile number", icon: Phone },
  { value: "textarea", label: "Long answer", icon: Text },
  { value: "number", label: "Number", icon: Hash },
  { value: "date", label: "Date", icon: Clock3 },
  { value: "age", label: "Age (calculated)", icon: Clock3 },
  { value: "select", label: "Dropdown", icon: ChevronDown },
  { value: "checkbox", label: "Checkbox", icon: CheckSquare },
];

function isFormField(value: unknown): value is FormField {
  if (!value || typeof value !== "object") return false;
  const field = value as Partial<FormField>;
  const defaultValueIsValid =
    field.defaultValue === undefined ||
    (field.type === "checkbox"
      ? typeof field.defaultValue === "boolean" ||
        (Array.isArray(field.defaultValue) && field.defaultValue.every((option) => typeof option === "string"))
      : typeof field.defaultValue === "string");
  const optionsAreValid =
    field.options === undefined ||
    (Array.isArray(field.options) && field.options.every((option) => typeof option === "string"));
  const selectDefaultIsValid =
    field.type !== "select" ||
    field.defaultValue === undefined ||
    (typeof field.defaultValue === "string" &&
      Array.isArray(field.options) &&
      field.options.includes(field.defaultValue));
  const calculatedFromIsValid =
    field.calculatedFrom === undefined || typeof field.calculatedFrom === "string";
  const conditionalRulesAreValid =
    field.conditionalRules === undefined ||
    (typeof field.conditionalRules === "object" &&
      field.conditionalRules !== null &&
      !Array.isArray(field.conditionalRules) &&
      Object.values(field.conditionalRules).every((targets) =>
        Array.isArray(targets) && targets.every((target) => typeof target === "string")
      ));
  return (
    typeof field.id === "string" &&
    typeof field.label === "string" &&
    fieldTypes.some(({ value: type }) => type === field.type) &&
    typeof field.required === "boolean" &&
    (field.defaultLocked === undefined || typeof field.defaultLocked === "boolean") &&
    calculatedFromIsValid &&
    conditionalRulesAreValid &&
    optionsAreValid &&
    defaultValueIsValid &&
    selectDefaultIsValid
  );
}

function parseFields(value: Json): FormField[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isFormField).map((field) => {
    if (field.type !== "checkbox" || (field.options && field.options.length > 0)) return field;
    return {
      ...field,
      options: ["Yes", "No"],
      defaultValue:
        typeof field.defaultValue === "boolean"
          ? [field.defaultValue ? "Yes" : "No"]
          : field.defaultValue,
    };
  });
}

function friendlyDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

function dateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function calculateAge(value: unknown, now = new Date()) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "—";
  const [birthYear, birthMonth, birthDay] = value.split("-").map(Number);
  const birth = new Date(birthYear, birthMonth - 1, birthDay);
  if (
    birth.getFullYear() !== birthYear ||
    birth.getMonth() !== birthMonth - 1 ||
    birth.getDate() !== birthDay
  ) return "—";

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (birth > today) return "—";

  const addMonthsClamped = (date: Date, amount: number) => {
    const absoluteMonth = date.getFullYear() * 12 + date.getMonth() + amount;
    const year = Math.floor(absoluteMonth / 12);
    const month = absoluteMonth % 12;
    const day = Math.min(date.getDate(), new Date(year, month + 1, 0).getDate());
    return new Date(year, month, day);
  };
  let years = today.getFullYear() - birth.getFullYear();
  if (addMonthsClamped(birth, years * 12) > today) years -= 1;
  let months = 0;
  while (months < 11 && addMonthsClamped(birth, years * 12 + months + 1) <= today) {
    months += 1;
  }
  const completedMonths = addMonthsClamped(birth, years * 12 + months);
  const days = Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
      Date.UTC(completedMonths.getFullYear(), completedMonths.getMonth(), completedMonths.getDate())) /
      86_400_000,
  );
  return `${years} ${years === 1 ? "Year" : "Years"} ${months} ${months === 1 ? "Month" : "Months"} ${days} ${days === 1 ? "day" : "days"}`;
}

function formatFieldAnswer(field: FormField, answers: Record<string, Json>) {
  if (field.type === "age") {
    return calculateAge(field.calculatedFrom ? answers[field.calculatedFrom] : undefined);
  }
  return formatAnswer(field, answers[field.id]);
}

async function getFunctionErrorMessage(error: { message: string }) {
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    const body: unknown = await error.context.clone().json().catch(() => null);
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  }
  return error.message;
}

function getDefaultAnswers(fields: FormField[]) {
  return fields.reduce<Record<string, FieldAnswer>>((answers, field) => {
    if (field.type !== "age" && field.defaultValue !== undefined) answers[field.id] = field.defaultValue;
    return answers;
  }, {});
}

function getCheckboxSelections(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((option): option is string => typeof option === "string");
  if (typeof value === "boolean") return [value ? "Yes" : "No"];
  return [];
}

function getPastedChoices(value: string) {
  return value.split(/[\t\r\n]+/).map((option) => option.trim()).filter(Boolean);
}

function getVisibleFieldIds(fields: FormField[], answers: Record<string, FieldAnswer>) {
  let visible = new Set(fields.map((field) => field.id));

  while (true) {
    const nextVisible = new Set(visible);

    for (const controller of fields) {
      if (!nextVisible.has(controller.id) || controller.type !== "select") continue;
      const rules = controller.conditionalRules;
      if (!rules) continue;

      const controlledIds = new Set(Object.values(rules).flat());
      const selectedOption = String(answers[controller.id] ?? "");
      const activeIds = new Set(rules[selectedOption] ?? []);

      for (const targetId of controlledIds) {
        if (!activeIds.has(targetId)) nextVisible.delete(targetId);
      }
    }

    if (nextVisible.size === visible.size && [...nextVisible].every((id) => visible.has(id))) {
      return visible;
    }
    visible = nextVisible;
  }
}

function sanitizeVisibleAnswers(fields: FormField[], answers: Record<string, FieldAnswer>) {
  const visibleIds = getVisibleFieldIds(fields, answers);
  return Object.fromEntries(Object.entries(answers).filter(([fieldId]) => visibleIds.has(fieldId)));
}

function isMissingAnswer(field: FormField, value: FieldAnswer | undefined) {
  if (field.type === "age") return false;
  return field.type === "checkbox"
    ? getCheckboxSelections(value).length === 0
    : value === undefined || value === "";
}

function isValidIndiaMobile(value: unknown) {
  return typeof value === "string" && /^[6-9]\d{9}$/.test(value);
}

const indiaMobilePattern = "[6-9][0-9]{9}";

function formatAnswer(field: FormField, value: Json | undefined) {
  if (field.type === "checkbox") return getCheckboxSelections(value).join(", ") || "—";
  return String(value ?? "—") || "—";
}

function responderName(submission: Submission, users: Profile[], currentUser: Profile) {
  const responder = [...users, currentUser].find((user) => user.id === submission.submitted_by);
  return responder ? responder.email.split("@")[0] : "Unknown responder";
}

function exportResponsesAsExcel(form: WorkForm, submissions: Submission[], allSubmissions: Submission[], users: Profile[], currentUser: Profile) {
  const headers = ["Response", "Responder", "Submitted", ...form.fields.map((field) => field.label || "Untitled question")];
  const rows = submissions.map((submission) => [
    String(allSubmissions.length - allSubmissions.findIndex((item) => item.id === submission.id)).padStart(2, "0"),
    responderName(submission, users, currentUser),
    friendlyDate(submission.created_at),
    ...form.fields.map((field) => formatFieldAnswer(field, submission.data)),
  ]);
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  worksheet["!cols"] = headers.map((header, columnIndex) => {
    const values = [header, ...rows.map((row) => String(row[columnIndex] ?? ""))];
    const maxLength = Math.min(50, Math.max(...values.map((value) => value.length)));
    return { wch: maxLength + 2 };
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Responses");
  const filename = (form.title || "form-responses")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "form-responses";
  XLSX.writeFile(workbook, `${filename}-responses.xlsx`, { compression: true });
}

function CheckboxQuestion({
  field,
  value,
  disabled,
  onChange,
}: {
  field: FormField;
  value: FieldAnswer | undefined;
  disabled: boolean;
  onChange: (selection: string[]) => void;
}) {
  const selected = getCheckboxSelections(value);

  return (
    <fieldset className="preview-field checkbox-question" disabled={disabled}>
      <legend className="preview-label">{field.label || "Untitled question"}{field.required && <span className="required-star"> *</span>}</legend>
      <div className="checkbox-option-list">
        {(field.options ?? []).map((option, index) => (
          <label key={`${option}-${index}`}>
            <input
              type="checkbox"
              checked={selected.includes(option)}
              onChange={() => onChange(selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option])}
            />
            {option}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [users, setUsers] = useState<Profile[]>([]);
  const [forms, setForms] = useState<WorkForm[]>([]);
  const [choiceLists, setChoiceLists] = useState<ChoiceList[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activePage, setActivePage] = useState<"dashboard" | "form" | "choice-lists" | "users">("dashboard");
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingForm, setEditingForm] = useState<WorkForm | null>(null);
  const [showChoiceListBuilder, setShowChoiceListBuilder] = useState(false);
  const [editingChoiceList, setEditingChoiceList] = useState<ChoiceList | null>(null);
  const [showUserCreator, setShowUserCreator] = useState(false);
  const [editingUser, setEditingUser] = useState<Profile | null>(null);
  const [activeTab, setActiveTab] = useState<"fill" | "responses">("fill");
  const [search, setSearch] = useState("");

  const loadWorkspace = useCallback(async (userId: string) => {
    if (!supabase) return;
    setLoading(true);
    setError("");

    const [profileResult, formResult, submissionResult] = await Promise.all([
      supabase.from("profiles").select("id,email,role,response_access,created_at").eq("id", userId).single(),
      supabase.from("forms").select("*").order("created_at", { ascending: false }),
      supabase.from("submissions").select("*").order("created_at", { ascending: false }),
    ]);

    const firstError = profileResult.error ?? formResult.error ?? submissionResult.error;
    if (firstError || !profileResult.data || !formResult.data || !submissionResult.data) {
      setError(firstError?.message ?? "Workspace data could not be loaded. Please try again.");
      setLoading(false);
      return;
    }

    let loadedChoiceLists: ChoiceList[] = [];
    if (profileResult.data.role === "admin") {
      const { data: choiceListData, error: choiceListError } = await supabase
        .from("choice_lists")
        .select("*")
        .order("created_at", { ascending: false });
      if (choiceListError) {
        setError(choiceListError.message);
        setLoading(false);
        return;
      }
      loadedChoiceLists = choiceListData;
    }

    setProfile(profileResult.data);
    setForms(
      formResult.data.map((form) => ({
        ...form,
        fields: parseFields(form.fields),
      })),
    );
    setSubmissions(
      submissionResult.data.map((submission) => ({
        ...submission,
        data:
          submission.data && typeof submission.data === "object" && !Array.isArray(submission.data)
            ? (submission.data as Record<string, Json>)
            : {},
      })),
    );
    setChoiceLists(loadedChoiceLists);
    const { data: userData, error: usersError } = await supabase
      .from("profiles")
      .select("id,email,role,response_access,created_at")
      .order("created_at", { ascending: false });
    if (usersError) {
      setError(usersError.message);
      setLoading(false);
      return;
    }
    setUsers(userData);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;
    let loadedUserId: string | null = null;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      if (data.session) {
        loadedUserId = data.session.user.id;
        void loadWorkspace(loadedUserId);
      } else {
        setLoading(false);
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (nextSession && event === "SIGNED_IN" && loadedUserId !== nextSession.user.id) {
        loadedUserId = nextSession.user.id;
        window.setTimeout(() => void loadWorkspace(nextSession.user.id), 0);
      } else if (nextSession && event === "USER_UPDATED") {
        window.setTimeout(() => void loadWorkspace(nextSession.user.id), 0);
      } else if (!nextSession) {
        loadedUserId = null;
        setProfile(null);
        setUsers([]);
        setForms([]);
        setChoiceLists([]);
        setSubmissions([]);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [loadWorkspace]);

  const selectedForm = forms.find((form) => form.id === selectedFormId) ?? null;
  const visibleForms = useMemo(
    () => forms.filter((form) => form.title.toLowerCase().includes(search.toLowerCase())),
    [forms, search],
  );
  const isAdmin = profile?.role === "admin";

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    setError("");
    setNotice("");

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) setError(signInError.message);
  }

  async function signOut() {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  async function saveForm(formId: string | null, title: string, description: string, responseAccess: "all" | "own", fields: FormField[]): Promise<string | null> {
    if (!supabase) return "Supabase is not configured.";

    if (formId) {
      const { data, error: saveError } = await supabase
        .from("forms")
        .update({
          title,
          description,
          response_access: responseAccess,
          fields: fields as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq("id", formId)
        .select("*")
        .single();

      if (saveError) return saveError.message;

      setForms((current) => current.map((form) => form.id === formId ? { ...data, fields } : form));
      setEditingForm(null);
      setShowBuilder(false);
      setNotice("Form updated successfully.");
      return null;
    }

    const { data, error: saveError } = await supabase
      .from("forms")
      .insert({ title, description, response_access: responseAccess, fields: fields as unknown as Json })
      .select("*")
      .single();

    if (saveError) {
      return saveError.message;
    }

    setForms((current) => [{ ...data, fields }, ...current]);
    setEditingForm(null);
    setShowBuilder(false);
    setSelectedFormId(data.id);
    setActivePage("form");
    setActiveTab("fill");
    return null;
  }

  async function saveChoiceList(listId: string | null, name: string, options: string[]): Promise<string | null> {
    if (!supabase) return "Supabase is not configured.";

    if (listId) {
      const { data, error: saveError } = await supabase
        .from("choice_lists")
        .update({ name, options, updated_at: new Date().toISOString() })
        .eq("id", listId)
        .select("*")
        .single();
      if (saveError) return saveError.message;

      setChoiceLists((current) => current.map((list) => list.id === listId ? data : list));
      setNotice("Choice list updated successfully.");
    } else {
      const { data, error: saveError } = await supabase
        .from("choice_lists")
        .insert({ name, options })
        .select("*")
        .single();
      if (saveError) return saveError.message;

      setChoiceLists((current) => [data, ...current]);
      setNotice("Choice list created successfully.");
    }

    setEditingChoiceList(null);
    setShowChoiceListBuilder(false);
    return null;
  }

  async function deleteChoiceList(choiceList: ChoiceList) {
    if (!supabase || !window.confirm(`Delete "${choiceList.name}"? Forms that copied these choices will not be affected.`)) return;
    setError("");
    const { error: deleteError } = await supabase.from("choice_lists").delete().eq("id", choiceList.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setChoiceLists((current) => current.filter((list) => list.id !== choiceList.id));
    setNotice("Choice list deleted.");
  }

  async function deleteForm(form: WorkForm) {
    if (!supabase || !window.confirm(`Delete "${form.title}" and all its submissions?`)) return;
    setError("");
    const { error: deleteError } = await supabase.from("forms").delete().eq("id", form.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setForms((current) => current.filter((item) => item.id !== form.id));
    setSubmissions((current) => current.filter((item) => item.form_id !== form.id));
  }

  async function deleteResponse(submission: Submission) {
    if (!supabase || !isAdmin || !window.confirm("Delete this response permanently?")) return;
    setError("");
    const { error: deleteError } = await supabase.from("submissions").delete().eq("id", submission.id);
    if (deleteError) {
      setError(deleteError.message);
      return;
    }
    setSubmissions((current) => current.filter((item) => item.id !== submission.id));
    setNotice("Response deleted.");
  }

  async function submitResponse(form: WorkForm, values: Record<string, Json>) {
    if (!supabase) return false;
    setError("");
    const { data, error: submitError } = await supabase
      .from("submissions")
      .insert({ form_id: form.id, data: values })
      .select("*")
      .single();

    if (submitError) {
      setError(submitError.message);
      return false;
    }

    setSubmissions((current) => [
      { ...data, data: data.data as Record<string, Json> },
      ...current,
    ]);
    setNotice("Response saved successfully.");
    setActiveTab("responses");
    return true;
  }

  async function updateResponse(submissionId: string, values: Record<string, Json>) {
    if (!supabase) return false;
    setError("");
    const { data, error: updateError } = await supabase
      .from("submissions")
      .update({ data: values })
      .eq("id", submissionId)
      .select("*")
      .single();

    if (updateError) {
      setError(updateError.message);
      return false;
    }

    setSubmissions((current) =>
      current.map((submission) =>
        submission.id === submissionId
          ? { ...data, data: data.data as Record<string, Json> }
          : submission,
      ),
    );
    setNotice("Response updated successfully.");
    return true;
  }

  async function createUser(email: string, role: Role): Promise<string | null> {
    if (!supabase) return "Supabase is not configured.";
    const { error: createError } = await supabase.functions.invoke("admin-create-user", {
      body: { email, role },
    });

    if (createError) {
      return await getFunctionErrorMessage(createError);
    }
    setShowUserCreator(false);
    const { data: userData, error: usersError } = await supabase
      .from("profiles")
      .select("id,email,role,response_access,created_at")
      .order("created_at", { ascending: false });
    if (usersError) {
      setError(`Account created, but the users list could not be refreshed: ${usersError.message}`);
    } else {
      setUsers(userData);
    }
    setNotice(`Account created for ${email} as ${role === "admin" ? "an administrator" : "a team member"}. The account uses the default password.`);
    return null;
  }

  async function manageUser(
    user: Profile,
    action: "update" | "delete" | "reset-password",
    changes: { email?: string; role?: Role } = {},
  ): Promise<string | null> {
    if (!supabase) return "Supabase is not configured.";
    const { error: manageError } = await supabase.functions.invoke("admin-manage-user", {
      body: { userId: user.id, action, ...changes },
    });
    if (manageError) return await getFunctionErrorMessage(manageError);

    if (action === "delete") {
      setUsers((current) => current.filter(({ id }) => id !== user.id));
      setNotice(`Deleted the account for ${user.email}.`);
    } else if (action === "update" && changes.email && changes.role) {
      const updatedProfile = { ...user, email: changes.email, role: changes.role };
      setUsers((current) => current.map((item) => item.id === user.id ? updatedProfile : item));
      if (profile?.id === user.id) setProfile(updatedProfile);
      setNotice(`Updated the account for ${changes.email}.`);
    } else {
      setNotice(`Password reset for ${user.email}.`);
    }
    return null;
  }

  async function resetUserPassword(user: Profile) {
    if (!window.confirm(`Reset ${user.email}'s password to the default password?`)) return;
    const resetError = await manageUser(user, "reset-password");
    if (resetError) setError(resetError);
  }

  async function deleteUser(user: Profile) {
    const confirmed = window.confirm(
      `Delete ${user.email}? This permanently removes their account and may also delete forms and responses associated with it.`,
    );
    if (!confirmed) return;
    const deleteError = await manageUser(user, "delete");
    if (deleteError) setError(deleteError);
  }

  if (!isSupabaseConfigured) {
    return (
      <main className="setup-screen">
        <div className="setup-card">
          <div className="brand-mark"><ClipboardList size={23} /></div>
          <span className="eyebrow">RBSK WORKSPACE</span>
          <h1>Connect your workspace</h1>
          <p>Add your Supabase project URL and anon key to <code>.env.local</code> to enable sign-in and data storage.</p>
          <div className="setup-note">
            <ShieldCheck size={18} />
            <span>Follow the setup steps in the project README. Keep your service-role key private.</span>
          </div>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="auth-screen">
        <div className="auth-intro">
          <div className="brand-mark brand-mark-light"><ClipboardList size={23} /></div>
          <span className="eyebrow">RBSK WORKSPACE</span>
          <h1>Good work starts with a clear picture.</h1>
          <p>Create the forms your team needs. Keep every response organized in one simple workspace.</p>
          <div className="auth-quote"><Sparkles size={17} /> Forms, responses, and your workday — together.</div>
        </div>
        <section className="auth-panel">
          <div className="auth-form-wrap">
            <span className="eyebrow">WELCOME BACK</span>
            <h2>Sign in to your account</h2>
            <p className="muted">Sign in with the account provided by your administrator.</p>
            <form className="stack-form" onSubmit={handleAuth}>
              <label>Email address<input name="email" type="email" placeholder="you@company.com" autoComplete="email" required /></label>
              <label>Password<input name="password" type="password" placeholder="Password" autoComplete="current-password" required /></label>
              <button className="button button-primary button-wide" type="submit">Sign in<ArrowRight size={17} /></button>
            </form>
            {error && <p className="alert alert-error" role="alert">{error}</p>}
            {notice && <p className="alert alert-success" role="status">{notice}</p>}
          </div>
          <span className="auth-footer">A little more clarity in every workday.</span>
        </section>
      </main>
    );
  }

  if (loading) {
    return <main className="loading-screen"><span className="spinner" /><p>Getting your workspace ready…</p></main>;
  }

  if (!profile) {
    return (
      <main className="setup-screen">
        <div className="setup-card">
          <div className="brand-mark"><ShieldCheck size={23} /></div>
          <span className="eyebrow">ACCOUNT SETUP</span>
          <h1>Your profile could not be loaded</h1>
          <p>{error || "The profile may not have been created yet. Check that you ran the Supabase schema setup."}</p>
          <button className="button button-secondary" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </main>
    );
  }

  const openForm = (form: WorkForm) => {
    setSelectedFormId(form.id);
    setActivePage("form");
    setActiveTab("fill");
    setNotice("");
  };

  const openFormEditor = (form: WorkForm) => {
    setEditingForm(form);
    setShowBuilder(true);
  };

  const closeFormBuilder = () => {
    setShowBuilder(false);
    setEditingForm(null);
  };

  const closeChoiceListBuilder = () => {
    setShowChoiceListBuilder(false);
    setEditingChoiceList(null);
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark"><ClipboardList size={21} /></div>
          <span>rbsk<span className="brand-dot">.</span></span>
        </div>
        <span className="sidebar-label">WORKSPACE</span>
        <button className={`nav-item ${activePage === "dashboard" ? "active" : ""}`} onClick={() => { setActivePage("dashboard"); setSelectedFormId(null); }}>
          <LayoutDashboard size={18} /> Dashboard
        </button>
        <button className={`nav-item ${activePage === "dashboard" ? "active-sub" : ""}`} onClick={() => { setActivePage("dashboard"); setSelectedFormId(null); }}>
          <FileText size={18} /> My forms <span className="nav-count">{forms.length}</span>
        </button>
        {isAdmin && <button className={`nav-item ${activePage === "users" ? "active" : ""}`} onClick={() => { setActivePage("users"); setSelectedFormId(null); setNotice(""); }}>
          <Users size={18} /> Created users <span className="nav-count">{users.length}</span>
        </button>}
        {isAdmin && <button className={`nav-item ${activePage === "choice-lists" ? "active" : ""}`} onClick={() => { setActivePage("choice-lists"); setSelectedFormId(null); setNotice(""); }}>
          <CheckSquare size={18} /> Choice lists
        </button>}
        <div className="sidebar-bottom">
          <div className="sidebar-help"><div className="help-icon"><Sparkles size={16} /></div><strong>Made for your work</strong><span>Build a form that fits the way you work.</span></div>
          <div className="user-card">
            <div className="avatar">{profile.email.slice(0, 1).toUpperCase()}</div>
            <div className="user-info"><strong>{profile.email.split("@")[0]}</strong><span>{isAdmin ? "Administrator" : "Team member"}</span></div>
            <button className="icon-button logout-button" title="Sign out" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{activePage === "form" && selectedForm ? selectedForm.title : activePage === "choice-lists" ? "Choice lists" : activePage === "users" ? "Created users" : "Dashboard"}</strong></div>
          <div className="topbar-right">
            <span className={`role-pill ${isAdmin ? "admin-pill" : ""}`}>{isAdmin && <ShieldCheck size={13} />}{isAdmin ? "Admin" : "User"}</span>
            <div className="avatar avatar-small">{profile.email.slice(0, 1).toUpperCase()}</div>
          </div>
        </header>

        <div className="page-content">
          {error && <div className="alert alert-error page-alert" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}><X size={16} /></button></div>}
          {notice && <div className="alert alert-success page-alert" role="status"><Check size={16} /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice("")}><X size={16} /></button></div>}

          {activePage === "form" && selectedForm ? (
            <FormWorkspace
              key={`${selectedForm.id}-${selectedForm.updated_at}`}
              form={selectedForm}
              submissions={submissions.filter((submission) => submission.form_id === selectedForm.id)}
              canDelete={isAdmin}
              onEdit={() => openFormEditor(selectedForm)}
              onBack={() => { setActivePage("dashboard"); setSelectedFormId(null); }}
              onSubmit={submitResponse}
              onUpdateResponse={updateResponse}
              onDelete={() => void deleteForm(selectedForm)}
              onDeleteResponse={(submission) => void deleteResponse(submission)}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              users={users}
              currentUser={profile}
            />
          ) : activePage === "choice-lists" && isAdmin ? (
            <ChoiceListsPage
              lists={choiceLists}
              onCreate={() => { setEditingChoiceList(null); setShowChoiceListBuilder(true); }}
              onEdit={(choiceList) => { setEditingChoiceList(choiceList); setShowChoiceListBuilder(true); }}
              onDelete={deleteChoiceList}
            />
          ) : activePage === "users" && isAdmin ? (
            <UsersPage
              users={users}
              currentUserId={profile.id}
              onCreate={() => setShowUserCreator(true)}
              onEdit={setEditingUser}
              onResetPassword={(user) => void resetUserPassword(user)}
              onDelete={(user) => void deleteUser(user)}
            />
          ) : (
            <Dashboard
              profile={profile}
              forms={visibleForms}
              allFormsCount={forms.length}
              submissions={submissions}
              search={search}
              setSearch={setSearch}
              onCreate={() => { setEditingForm(null); setShowBuilder(true); }}
              onAddUser={() => setShowUserCreator(true)}
              onOpen={openForm}
              onEdit={openFormEditor}
              onDelete={deleteForm}
              onSelectTab={(form) => { openForm(form); setActiveTab("responses"); }}
              isAdmin={isAdmin}
            />
          )}
        </div>
      </main>

      {showBuilder && <FormBuilder form={editingForm ?? undefined} choiceLists={choiceLists} onClose={closeFormBuilder} onSave={saveForm} />}
      {showChoiceListBuilder && isAdmin && <ChoiceListBuilder list={editingChoiceList ?? undefined} onClose={closeChoiceListBuilder} onSave={saveChoiceList} />}
      {showUserCreator && isAdmin && <UserCreator onClose={() => setShowUserCreator(false)} onCreate={createUser} />}
      {editingUser && isAdmin && <UserEditor user={editingUser} currentUserId={profile.id} onClose={() => setEditingUser(null)} onSave={(email, role) => manageUser(editingUser, "update", { email, role })} />}
    </div>
  );
}

function Dashboard({
  profile,
  forms,
  allFormsCount,
  submissions,
  search,
  setSearch,
  onCreate,
  onAddUser,
  onOpen,
  onEdit,
  onDelete,
  onSelectTab,
  isAdmin,
}: {
  profile: Profile;
  forms: WorkForm[];
  allFormsCount: number;
  submissions: Submission[];
  search: string;
  setSearch: (value: string) => void;
  onCreate: () => void;
  onAddUser: () => void;
  onOpen: (form: WorkForm) => void;
  onEdit: (form: WorkForm) => void;
  onDelete: (form: WorkForm) => void;
  onSelectTab: (form: WorkForm) => void;
  isAdmin: boolean;
}) {
  const recentSubmissions = submissions.slice(0, 5);
  const formById = new Map(forms.map((form) => [form.id, form]));

  return (
    <>
      <section className="welcome-row">
        <div>
          <span className="eyebrow">YOUR WORKSPACE</span>
          <h1>Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, {profile.email.split("@")[0]}</h1>
          <p>Here’s what’s happening with your forms today.</p>
        </div>
        {isAdmin && <div className="welcome-actions">
          <button className="button button-secondary" onClick={onAddUser}><UserPlus size={17} /> Add user</button>
          <button className="button button-primary" onClick={onCreate}><Plus size={18} /> Create a form</button>
        </div>}
      </section>

      <section className="stats-grid" aria-label="Workspace statistics">
        <StatCard icon={<FileText size={19} />} label="Total forms" value={allFormsCount} detail="Ready to collect responses" color="lavender" />
        <StatCard icon={<BarChart3 size={19} />} label="Responses" value={submissions.length} detail="Across all your forms" color="mint" />
        <StatCard icon={<ClipboardList size={19} />} label="Active forms" value={allFormsCount} detail="Available in your workspace" color="peach" />
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div><h2>{isAdmin ? "All forms" : "Available forms"}</h2><p>{isAdmin ? "Build and manage workspace forms." : "Choose a form and submit a response."}</p></div>
          <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search forms" aria-label="Search forms" /></label>
        </div>
        {forms.length > 0 ? (
          <div className="forms-grid">
            {forms.map((form, index) => {
              const count = submissions.filter((submission) => submission.form_id === form.id).length;
              return (
                <article className="form-card" key={form.id}>
                  <div className="form-card-top">
                    <div className={`form-icon form-icon-${index % 4}`}><FileText size={20} /></div>
                    {isAdmin && <button className="icon-button delete-form" title="Delete form" aria-label={`Delete ${form.title}`} onClick={() => onDelete(form)}><Trash2 size={16} /></button>}
                  </div>
                  <button className="form-card-title" onClick={() => onOpen(form)}>{form.title}</button>
                  <p className="form-card-description">{form.description || "No description yet."}</p>
                  <div className="form-card-footer">
                    <span><ClipboardList size={14} /> {form.fields.length} {form.fields.length === 1 ? "field" : "fields"}</span>
                    <span><BarChart3 size={14} /> {count} {count === 1 ? "response" : "responses"}</span>
                  </div>
                  <div className="form-card-actions">
                    <button className="text-button" onClick={() => onOpen(form)}>Open form <ArrowRight size={15} /></button>
                    {isAdmin && <button className="text-button" onClick={() => onEdit(form)}><Pencil size={14} /> Edit</button>}
                    <button className="text-button muted-action" onClick={() => onSelectTab(form)}>Responses</button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><FilePlus2 size={25} /></div>
            <h3>{search ? "No forms found" : "A fresh start"}</h3>
            <p>{search ? "Try a different search term." : isAdmin ? "Create your first form and start collecting useful responses." : "There are no forms available yet. Ask an administrator to create one."}</p>
            {!search && isAdmin && <button className="button button-primary" onClick={onCreate}><Plus size={17} /> Create your first form</button>}
          </div>
        )}
      </section>

      <section className="section-block recent-block">
        <div className="section-heading">
          <div><h2>Recent responses</h2><p>Latest responses across the workspace.</p></div>
        </div>
        {recentSubmissions.length > 0 ? (
          <div className="responses-table-wrap">
            <table className="responses-table">
              <thead><tr><th>FORM</th><th>RESPONSE</th><th>SUBMITTED</th><th /></tr></thead>
              <tbody>
                {recentSubmissions.map((submission) => {
                  const form = formById.get(submission.form_id);
                  if (!form) return null;
                  return (
                    <tr key={submission.id}>
                      <td><span className="table-form-icon"><FileText size={16} /></span><strong>{form.title}</strong></td>
                      <td>{form.fields.slice(0, 1).map((field) => formatFieldAnswer(field, submission.data))}</td>
                      <td className="date-cell">{friendlyDate(submission.created_at)}</td>
                      <td><button className="icon-button" aria-label={`View responses for ${form.title}`} onClick={() => onSelectTab(form)}><ArrowRight size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="quiet-empty"><BarChart3 size={18} /><span>No responses yet. They’ll show up here once a form is submitted.</span></div>}
      </section>
    </>
  );
}

function ChoiceListsPage({
  lists,
  onCreate,
  onEdit,
  onDelete,
}: {
  lists: ChoiceList[];
  onCreate: () => void;
  onEdit: (list: ChoiceList) => void;
  onDelete: (list: ChoiceList) => void;
}) {
  return (
    <>
      <section className="welcome-row">
        <div>
          <span className="eyebrow">ADMIN TOOLS</span>
          <h1>Choice lists</h1>
          <p>Save reusable choices for dropdown and checkbox questions.</p>
        </div>
        <button className="button button-primary" onClick={onCreate}><Plus size={17} /> New choice list</button>
      </section>
      <section className="section-block">
        <div className="section-heading">
          <div><h2>Saved lists</h2><p>Select a list while building a form to copy its choices.</p></div>
        </div>
        {lists.length ? (
          <div className="forms-grid">
            {lists.map((list, index) => (
              <article className="form-card" key={list.id}>
                <div className="form-card-top">
                  <div className={`form-icon form-icon-${index % 4}`}><CheckSquare size={20} /></div>
                  <span className="choice-list-count">{list.options.length} {list.options.length === 1 ? "choice" : "choices"}</span>
                </div>
                <h3 className="choice-list-title">{list.name}</h3>
                <div className="choice-list-values">{list.options.map((option, optionIndex) => <span key={`${option}-${optionIndex}`}>{option}</span>)}</div>
                <div className="form-card-actions">
                  <button className="text-button" onClick={() => onEdit(list)}><Pencil size={14} /> Edit list</button>
                  <button className="text-button choice-list-delete" onClick={() => void onDelete(list)}><Trash2 size={14} /> Delete</button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><CheckSquare size={24} /></div>
            <h3>No saved lists yet</h3>
            <p>Create a list of choices to reuse in dropdown and checkbox questions.</p>
            <button className="button button-primary" onClick={onCreate}><Plus size={17} /> Create a choice list</button>
          </div>
        )}
      </section>
    </>
  );
}

function ChoiceListBuilder({
  list,
  onClose,
  onSave,
}: {
  list?: ChoiceList;
  onClose: () => void;
  onSave: (listId: string | null, name: string, options: string[]) => Promise<string | null>;
}) {
  const [name, setName] = useState(() => list?.name ?? "");
  const [options, setOptions] = useState<string[]>(() => list?.options ?? [""]);
  const [pastedOptions, setPastedOptions] = useState("");
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  function addPastedOptions() {
    const choices = getPastedChoices(pastedOptions);
    if (!choices.length) {
      setLocalError("Paste at least one choice.");
      return;
    }
    setOptions((current) => [...current.filter((option) => option.trim()), ...choices]);
    setPastedOptions("");
    setLocalError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedOptions = options.map((option) => option.trim());
    if (!name.trim()) {
      setLocalError("Give your choice list a name.");
      return;
    }
    if (!trimmedOptions.length || trimmedOptions.some((option) => !option)) {
      setLocalError("Every choice needs a label.");
      return;
    }
    if (new Set(trimmedOptions).size !== trimmedOptions.length) {
      setLocalError("Choices in a list must be unique.");
      return;
    }

    setLocalError("");
    setSaving(true);
    const saveError = await onSave(list?.id ?? null, name.trim(), trimmedOptions);
    if (saveError) setLocalError(saveError);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="builder-modal" role="dialog" aria-modal="true" aria-labelledby="choice-list-title">
        <header className="modal-header">
          <div><span className="eyebrow">ADMIN TOOLS</span><h2 id="choice-list-title">{list ? "Edit choice list" : "Create a choice list"}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close choice list editor" disabled={saving}><X size={20} /></button>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="builder-scroll">
            <div className="builder-intro"><div className="builder-icon"><CheckSquare size={22} /></div><div><strong>Reusable choices</strong><span>Saved lists can be copied into dropdown and checkbox questions.</span></div></div>
            <label className="builder-label">List name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Departments" maxLength={100} required autoFocus /></label>
            <div className="options-input choices-editor">
              <span>Choices</span>
              <div className="choice-list">
                {options.map((option, index) => (
                  <div className="choice-row" key={index}>
                    <input
                      aria-label={`Choice ${index + 1}`}
                      value={option}
                      onChange={(event) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                      onPaste={(event) => {
                        const pastedChoices = getPastedChoices(event.clipboardData.getData("text"));
                        if (pastedChoices.length < 2) return;
                        event.preventDefault();
                        setOptions((current) => [
                          ...current.slice(0, index),
                          ...pastedChoices,
                          ...current.slice(index + 1),
                        ]);
                      }}
                      placeholder={`Choice ${index + 1}`}
                      maxLength={120}
                      required
                    />
                    <button className="icon-button" type="button" onClick={() => setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove choice ${index + 1}`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <button className="button button-secondary choice-add" type="button" onClick={() => setOptions((current) => [...current, ""])}>
                <Plus size={14} /> Add choice
              </button>
              <div className="options-input choice-paste">
                <span>Paste multiple choices</span>
                <textarea value={pastedOptions} onChange={(event) => setPastedOptions(event.target.value)} placeholder="Paste one choice per line" rows={3} />
                <button className="button button-secondary choice-add" type="button" onClick={addPastedOptions}><Plus size={14} /> Add choices</button>
              </div>
              <span className="choice-list-note">Paste one choice per line, then select Add choices.</span>
              <span className="choice-list-note">Forms copy these choices when you select this list. Changes here won’t update existing forms.</span>
            </div>
            {localError && <p className="alert alert-error" role="alert">{localError}</p>}
          </div>
          <footer className="builder-footer">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : list ? "Save changes" : "Create list"}{!saving && <ArrowRight size={16} />}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function StatCard({ icon, label, value, detail, color }: { icon: React.ReactNode; label: string; value: number; detail: string; color: string }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${color}`}>{icon}</div>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value.toLocaleString()}</strong>
      <span className="stat-detail">{detail}</span>
    </article>
  );
}

function FormBuilder({ form, choiceLists, onClose, onSave }: { form?: WorkForm; choiceLists: ChoiceList[]; onClose: () => void; onSave: (formId: string | null, title: string, description: string, responseAccess: "all" | "own", fields: FormField[]) => Promise<string | null> }) {
  const [title, setTitle] = useState(() => form?.title ?? "");
  const [description, setDescription] = useState(() => form?.description ?? "");
  const [responseAccess, setResponseAccess] = useState<"all" | "own">(() => form?.response_access ?? "own");
  const [fields, setFields] = useState<FormField[]>(() => form?.fields ?? [
    { id: crypto.randomUUID(), label: "Name", type: "text", required: true },
    { id: crypto.randomUUID(), label: "Department", type: "text", required: false },
    { id: crypto.randomUUID(), label: "Notes", type: "textarea", required: false },
  ]);
  const [pastedChoices, setPastedChoices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  function addField(type: FieldType = "text") {
    const option = fieldTypes.find((fieldType) => fieldType.value === type);
    setFields((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        label: type === "age" ? "Age" : option?.label ?? "Question",
        type,
        required: false,
        ...(type === "age" ? { calculatedFrom: current.find((field) => field.type === "date")?.id ?? "" } : {}),
        ...(type === "select" || type === "checkbox" ? { options: ["Option 1", "Option 2"] } : {}),
      },
    ]);
  }

  function updateField(id: string, changes: Partial<FormField>) {
    setFields((current) => current.map((field) => field.id === id ? { ...field, ...changes } : field));
  }

  function addChoice(id: string) {
    setFields((current) => current.map((field) => field.id === id
      ? { ...field, options: [...(field.options ?? []), ""] }
      : field));
  }

  function updateChoices(id: string, index: number, replacements: string[]) {
    setFields((current) => current.map((field) => {
      if (field.id !== id) return field;
      const previousOptions = field.options ?? [];
      const previousChoice = previousOptions[index];
      const options = [
        ...previousOptions.slice(0, index),
        ...replacements,
        ...previousOptions.slice(index + 1),
      ];
      const defaultValue = field.type === "checkbox"
        ? getCheckboxSelections(field.defaultValue)
            .map((option) => option === previousChoice ? replacements[0] : option)
            .filter((option) => option && options.includes(option))
        : typeof field.defaultValue === "string" && field.defaultValue === previousChoice
          ? replacements[0] || undefined
          : field.defaultValue;
      const nextDefaultValue = Array.isArray(defaultValue)
        ? defaultValue.length ? defaultValue : undefined
        : typeof defaultValue === "string" && !options.includes(defaultValue)
          ? undefined
          : defaultValue;
      let conditionalRules = field.conditionalRules;
      if (field.type === "select" && conditionalRules) {
        conditionalRules = Object.fromEntries(
          Object.entries(conditionalRules)
            .filter(([option]) => option !== previousChoice)
            .concat(replacements[0] ? [[replacements[0], conditionalRules[previousChoice] ?? []]] : [])
        );
      }
      return {
        ...field,
        options,
        conditionalRules,
        defaultValue: nextDefaultValue,
        defaultLocked: nextDefaultValue === undefined ? false : field.defaultLocked,
      };
    }));
  }

  function updateChoice(id: string, index: number, value: string) {
    updateChoices(id, index, [value]);
  }

  function removeChoice(id: string, index: number) {
    setFields((current) => current.map((field) => {
      if (field.id !== id) return field;
      const removedChoice = field.options?.[index];
      const options = (field.options ?? []).filter((_, optionIndex) => optionIndex !== index);
      const defaultValue = field.type === "checkbox"
        ? getCheckboxSelections(field.defaultValue).filter((option) => options.includes(option))
        : typeof field.defaultValue === "string" && options.includes(field.defaultValue)
          ? field.defaultValue
          : undefined;
      const nextDefaultValue = Array.isArray(defaultValue)
        ? defaultValue.length ? defaultValue : undefined
        : defaultValue;
      const conditionalRules = field.type === "select" && field.conditionalRules
        ? Object.fromEntries(Object.entries(field.conditionalRules).filter(([option]) => option !== removedChoice))
        : field.conditionalRules;
      return {
        ...field,
        options,
        conditionalRules,
        defaultValue: nextDefaultValue,
        defaultLocked: nextDefaultValue === undefined ? false : field.defaultLocked,
      };
    }));
  }

  function addPastedChoices(id: string) {
    const choices = getPastedChoices(pastedChoices[id] ?? "");
    if (!choices.length) {
      setLocalError("Paste at least one choice.");
      return;
    }
    updateField(id, {
      options: [...(fields.find((field) => field.id === id)?.options ?? []).filter((option) => option.trim()), ...choices],
    });
    setPastedChoices((current) => ({ ...current, [id]: "" }));
    setLocalError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setLocalError("Give your form a title before saving.");
      return;
    }
    if (fields.some((field) => !field.label.trim())) {
      setLocalError("Every field needs a question label.");
      return;
    }
    if (fields.some((field) =>
      field.type === "india-mobile" &&
      typeof field.defaultValue === "string" &&
      field.defaultValue !== "" &&
      !isValidIndiaMobile(field.defaultValue)
    )) {
      setLocalError("Enter a valid Indian mobile number for each default answer.");
      return;
    }
    if (fields.some((field) =>
      field.type === "age" &&
      !fields.some((source) => source.id === field.calculatedFrom && source.type === "date")
    )) {
      setLocalError("Choose a date question for every calculated age field.");
      return;
    }
    if (fields.some((field) =>
      (field.type === "checkbox" || field.type === "select") &&
      (!field.options?.length || field.options.some((option) => !option.trim()))
    )) {
      setLocalError("Every choice needs a label.");
      return;
    }
    setLocalError("");
    setSaving(true);
    const saveError = await onSave(form?.id ?? null, title.trim(), description.trim(), responseAccess, fields);
    if (saveError) setLocalError(saveError);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="builder-modal" role="dialog" aria-modal="true" aria-labelledby="builder-title">
        <header className="modal-header">
          <div><span className="eyebrow">FORM BUILDER</span><h2 id="builder-title">{form ? "Edit form" : "Create a new form"}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close form builder"><X size={20} /></button>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="builder-scroll">
            <div className="builder-intro"><div className="builder-icon"><FilePlus2 size={22} /></div><div><strong>{form ? "Update your form" : "Start with the basics"}</strong><span>{form ? "Change the details and questions, then save your updates." : "Give your form a name and a few details."}</span></div></div>
            <label className="builder-label">Form name<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Weekly work report" maxLength={100} required autoFocus /></label>
            <label className="builder-label">Description <span className="optional-label">Optional</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this form for?" rows={2} maxLength={500} /></label>
            <label className="builder-label">Response access<select value={responseAccess} onChange={(event) => setResponseAccess(event.target.value === "all" ? "all" : "own")}>
              <option value="own">Own responses only</option>
              <option value="all">All responses</option>
            </select></label>
            <div className="fields-heading"><div><strong>Questions</strong><span>{fields.length} {fields.length === 1 ? "field" : "fields"}</span></div></div>
            {fields.length ? (
              <div className="builder-fields">
                {fields.map((field, index) => (
                  <div className="builder-field" key={field.id}>
                    <div className="field-number">{String(index + 1).padStart(2, "0")}</div>
                    <div className="field-config">
                      <div className="field-config-top">
                        <input className="field-question" aria-label={`Question ${index + 1}`} value={field.label} onChange={(event) => updateField(field.id, { label: event.target.value })} placeholder="Write your question" maxLength={120} />
                        <select aria-label={`Type for question ${index + 1}`} value={field.type} onChange={(event) => {
                          const type = event.target.value as FieldType;
                          updateField(field.id, {
                            type,
                            options: type === "select" || type === "checkbox" ? ["Option 1", "Option 2"] : undefined,
                            calculatedFrom: type === "age" ? fields.find((item) => item.type === "date")?.id ?? "" : undefined,
                            required: type === "age" ? false : field.required,
                            defaultValue: undefined,
                            defaultLocked: false,
                          });
                        }}>
                          {fieldTypes.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                        </select>
                        <button className="icon-button field-remove" type="button" onClick={() => setFields((current) => current.filter((item) => item.id !== field.id))} aria-label={`Remove question ${index + 1}`}><Trash2 size={16} /></button>
                      </div>
                        {field.type === "age" && (
                          <>
                            <label className="options-input">Calculate age from
                              <select value={field.calculatedFrom ?? ""} onChange={(event) => updateField(field.id, { calculatedFrom: event.target.value })}>
                                <option value="">Choose a date question</option>
                                {fields.filter((item) => item.type === "date").map((dateField) => (
                                  <option key={dateField.id} value={dateField.id}>{dateField.label || "Untitled date question"}</option>
                                ))}
                              </select>
                            </label>
                            <span className="choice-list-note">This value is calculated from the selected date and cannot be entered by respondents.</span>
                          </>
                        )}
                      {(field.type === "select" || field.type === "checkbox") && choiceLists.length > 0 && (
                        <label className="options-input">Copy choices from a saved list
                          <select defaultValue="" onChange={(event) => {
                            const choiceList = choiceLists.find((list) => list.id === event.target.value);
                            if (choiceList) {
                              updateField(field.id, {
                                options: [...choiceList.options],
                                defaultValue: undefined,
                                defaultLocked: false,
                              });
                            }
                          }}>
                            <option value="">Select a list to copy</option>
                            {choiceLists.map((choiceList) => <option value={choiceList.id} key={choiceList.id}>{choiceList.name}</option>)}
                          </select>
                          <span className="choice-list-note">Choices are copied; later list edits won’t change this form.</span>
                        </label>
                      )}
                      {field.type === "select" && <>
                        <label className="options-input">Default answer<select value={typeof field.defaultValue === "string" ? field.defaultValue : ""} onChange={(event) => {
                          const defaultValue = event.target.value || undefined;
                          updateField(field.id, { defaultValue, defaultLocked: defaultValue === undefined ? false : field.defaultLocked });
                        }}>
                          <option value="">No default</option>{(field.options ?? []).map((option, optionIndex) => <option value={option} key={`${option}-${optionIndex}`}>{option}</option>)}
                        </select></label>
                        <div className="options-input conditional-rules-editor">
                          <span>Show follow-up questions</span>
                          {(field.options ?? []).map((option, optionIndex) => (
                            <div className="conditional-rule" key={`${field.id}-${optionIndex}`}>
                              <strong>{option || `Choice ${optionIndex + 1}`}</strong>
                              <div className="conditional-rule-fields">
                                {fields.filter((target) => target.id !== field.id).map((target) => {
                                  const targetIds = field.conditionalRules?.[option] ?? [];
                                  const checked = targetIds.includes(target.id);
                                  return (
                                    <label key={target.id}>
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(event) => {
                                          const nextIds = event.target.checked
                                            ? [...targetIds, target.id]
                                            : targetIds.filter((targetId) => targetId !== target.id);
                                          updateField(field.id, {
                                            conditionalRules: {
                                              ...(field.conditionalRules ?? {}),
                                              [option]: nextIds,
                                            },
                                          });
                                        }}
                                      />
                                      {target.label || "Untitled question"}
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                          <span className="choice-list-note">Unselected questions stay hidden and their saved answers are cleared.</span>
                        </div>
                      </>}
                      {field.type === "checkbox" && <>
                        <div className="options-input">
                          <span>Default answers</span>
                          <div className="checkbox-option-list">
                            {(field.options ?? []).map((option, optionIndex) => (
                              <label key={`${option}-${optionIndex}`}>
                                <input
                                  type="checkbox"
                                  checked={getCheckboxSelections(field.defaultValue).includes(option)}
                                  onChange={() => {
                                    const current = getCheckboxSelections(field.defaultValue);
                                    const defaultValue = current.includes(option)
                                      ? current.filter((item) => item !== option)
                                      : [...current, option];
                                    updateField(field.id, {
                                      defaultValue: defaultValue.length ? defaultValue : undefined,
                                      defaultLocked: defaultValue.length ? field.defaultLocked : false,
                                    });
                                  }}
                                />
                                {option}
                              </label>
                            ))}
                          </div>
                        </div>
                      </>}
                      {(field.type === "select" || field.type === "checkbox") && (
                        <div className="options-input choices-editor">
                          <span>Choices</span>
                          <div className="choice-list">
                            {(field.options ?? []).map((option, optionIndex) => (
                              <div className="choice-row" key={optionIndex}>
                                <input
                                  aria-label={`Choice ${optionIndex + 1} for question ${index + 1}`}
                                  value={option}
                                  onChange={(event) => updateChoice(field.id, optionIndex, event.target.value)}
                                  onPaste={(event) => {
                                    const pastedChoices = getPastedChoices(event.clipboardData.getData("text"));
                                    if (pastedChoices.length < 2) return;
                                    event.preventDefault();
                                    updateChoices(field.id, optionIndex, pastedChoices);
                                  }}
                                  placeholder={`Choice ${optionIndex + 1}`}
                                  required
                                />
                                <button
                                  className="icon-button"
                                  type="button"
                                  onClick={() => removeChoice(field.id, optionIndex)}
                                  aria-label={`Remove choice ${optionIndex + 1} from question ${index + 1}`}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            ))}
                          </div>
                          <button className="button button-secondary choice-add" type="button" onClick={() => addChoice(field.id)}>
                            <Plus size={14} /> Add choice
                          </button>
                          <div className="options-input choice-paste">
                            <span>Paste multiple choices</span>
                            <textarea
                              value={pastedChoices[field.id] ?? ""}
                              onChange={(event) => setPastedChoices((current) => ({ ...current, [field.id]: event.target.value }))}
                              placeholder="Paste one choice per line"
                              rows={3}
                            />
                            <button className="button button-secondary choice-add" type="button" onClick={() => addPastedChoices(field.id)}><Plus size={14} /> Add choices</button>
                          </div>
                          <span className="choice-list-note">Paste one choice per line, then select Add choices.</span>
                        </div>
                      )}
                      {field.type === "textarea" ? (
                        <label className="options-input">Default answer<textarea rows={2} value={typeof field.defaultValue === "string" ? field.defaultValue : ""} onChange={(event) => {
                          const defaultValue = event.target.value || undefined;
                          updateField(field.id, { defaultValue, defaultLocked: defaultValue === undefined ? false : field.defaultLocked });
                        }} placeholder="None" /></label>
                      ) : field.type !== "select" && field.type !== "age" ? (
                        field.type !== "checkbox" && <label className="options-input">Default answer<input type={field.type === "india-mobile" ? "tel" : field.type} inputMode={field.type === "india-mobile" ? "tel" : undefined} pattern={field.type === "india-mobile" ? indiaMobilePattern : undefined} maxLength={field.type === "india-mobile" ? 10 : undefined} value={typeof field.defaultValue === "string" ? field.defaultValue : ""} onChange={(event) => {
                          const defaultValue = event.target.value || undefined;
                          updateField(field.id, { defaultValue, defaultLocked: defaultValue === undefined ? false : field.defaultLocked });
                        }} /></label>
                      ) : null}
                      {field.type !== "age" && <>
                        <label className="required-toggle" title="Respondents cannot change this answer when locked.">
                          <input type="checkbox" checked={field.defaultLocked ?? false} disabled={field.defaultValue === undefined} onChange={(event) => updateField(field.id, { defaultLocked: event.target.checked })} />
                          <span>Lock default answer</span>
                        </label>
                        <label className="required-toggle"><input type="checkbox" checked={field.required} onChange={(event) => updateField(field.id, { required: event.target.checked })} /><span>Required</span></label>
                      </>}
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="no-fields"><Text size={19} /><span>Add the questions you want people to answer.</span></div>}
            <div className="add-field-area">
              <span className="add-field-label">ADD A QUESTION</span>
              <div className="field-type-list">
                {fieldTypes.map(({ value, label, icon: Icon }) => <button key={value} type="button" onClick={() => addField(value)}><Icon size={16} /><span>{label}</span><Plus size={15} /></button>)}
              </div>
            </div>
            {localError && <p className="alert alert-error" role="alert">{localError}</p>}
          </div>
          <footer className="builder-footer">
            <button className="button button-secondary" type="button" onClick={onClose}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : form ? "Save changes" : "Create form"}{!saving && <ArrowRight size={16} />}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function UsersPage({
  users,
  currentUserId,
  onCreate,
  onEdit,
  onResetPassword,
  onDelete,
}: {
  users: Profile[];
  currentUserId: string;
  onCreate: () => void;
  onEdit: (user: Profile) => void;
  onResetPassword: (user: Profile) => void;
  onDelete: (user: Profile) => void;
}) {
  return (
    <>
      <section className="welcome-row">
        <div>
          <span className="eyebrow">USER MANAGEMENT</span>
          <h1>Created users</h1>
          <p>View the accounts in your workspace and their assigned roles.</p>
        </div>
        <button className="button button-primary" onClick={onCreate}><UserPlus size={17} /> Create user</button>
      </section>
      <section className="section-block">
        <div className="section-heading">
          <div><h2>All users</h2><p>{users.length} {users.length === 1 ? "account" : "accounts"} in this workspace.</p></div>
        </div>
        {users.length ? (
          <div className="responses-table-wrap">
            <table className="responses-table users-table">
              <thead><tr><th>EMAIL</th><th>ROLE</th><th>CREATED</th><th>ACTIONS</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.email}</td>
                    <td><span className={`role-pill ${user.role === "admin" ? "admin-pill" : ""}`}>{user.role === "admin" ? "Administrator" : "Team member"}</span></td>
                    <td className="date-cell">{friendlyDate(user.created_at)}</td>
                    <td>
                      <div className="user-actions">
                        <button className="text-button" onClick={() => onEdit(user)}><Pencil size={14} /> Edit</button>
                        <button className="text-button" onClick={() => onResetPassword(user)}><KeyRound size={14} /> Reset password</button>
                        {user.id !== currentUserId && <button className="text-button user-delete-action" onClick={() => onDelete(user)}><Trash2 size={14} /> Delete</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><Users size={24} /></div>
            <h3>No users found</h3>
            <p>Create an account to invite someone to this workspace.</p>
            <button className="button button-primary" onClick={onCreate}><UserPlus size={17} /> Create the first user</button>
          </div>
        )}
      </section>
    </>
  );
}

function UserEditor({
  user,
  currentUserId,
  onClose,
  onSave,
}: {
  user: Profile;
  currentUserId: string;
  onClose: () => void;
  onSave: (email: string, role: Role) => Promise<string | null>;
}) {
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState<Role>(user.role);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError("");
    setSaving(true);
    const saveError = await onSave(email.trim(), role);
    setSaving(false);
    if (saveError) setLocalError(saveError);
    else onClose();
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="builder-modal user-modal" role="dialog" aria-modal="true" aria-labelledby="user-editor-title">
        <header className="modal-header">
          <div><span className="eyebrow">USER MANAGEMENT</span><h2 id="user-editor-title">Edit user</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close user editor" disabled={saving}><X size={20} /></button>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="builder-scroll">
            <label className="builder-label">Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required autoFocus /></label>
            <label className="builder-label">Role<select value={role} disabled={user.id === currentUserId} onChange={(event) => setRole(event.target.value === "admin" ? "admin" : "user")}>
              <option value="user">Team member</option>
              <option value="admin">Administrator</option>
            </select></label>
            {user.id === currentUserId && <p className="muted">You cannot change your own administrator role.</p>}
            {localError && <p className="alert alert-error" role="alert">{localError}</p>}
          </div>
          <footer className="builder-footer">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}{!saving && <ArrowRight size={16} />}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function UserCreator({ onClose, onCreate }: { onClose: () => void; onCreate: (email: string, role: Role) => Promise<string | null> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("user");
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError("");
    setSaving(true);
    const createError = await onCreate(email.trim(), role);
    if (createError) setLocalError(createError);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="builder-modal user-modal" role="dialog" aria-modal="true" aria-labelledby="user-creator-title">
        <header className="modal-header">
          <div><span className="eyebrow">USER MANAGEMENT</span><h2 id="user-creator-title">Create a user account</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close user form" disabled={saving}><X size={20} /></button>
        </header>
        <form onSubmit={handleSubmit}>
          <div className="builder-scroll">
            <div className="builder-intro"><div className="builder-icon"><UserPlus size={22} /></div><div><strong>Set up a workspace account</strong><span>Choose the access level for this account.</span></div></div>
            <label className="builder-label">Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="user@company.com" autoComplete="email" required autoFocus /></label>
            <label className="builder-label">Role<select value={role} onChange={(event) => setRole(event.target.value === "admin" ? "admin" : "user")}>
              <option value="user">Team member</option>
              <option value="admin">Administrator</option>
            </select></label>
            <p className="muted">The new account uses the configured default password and can sign in immediately. Share it securely.</p>
            {localError && <p className="alert alert-error" role="alert">{localError}</p>}
          </div>
          <footer className="builder-footer">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="button button-primary" type="submit" disabled={saving}>{saving ? "Creating…" : "Create user"}{!saving && <ArrowRight size={16} />}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function FormWorkspace({
  form,
  submissions,
  canDelete,
  onEdit,
  onBack,
  onSubmit,
  onUpdateResponse,
  onDelete,
  onDeleteResponse,
  activeTab,
  setActiveTab,
  users,
  currentUser,
}: {
  form: WorkForm;
  submissions: Submission[];
  canDelete: boolean;
  onEdit: () => void;
  onBack: () => void;
  onSubmit: (form: WorkForm, values: Record<string, Json>) => Promise<boolean>;
  onUpdateResponse: (submissionId: string, values: Record<string, Json>) => Promise<boolean>;
  onDelete: () => void;
  onDeleteResponse: (submission: Submission) => void;
  activeTab: "fill" | "responses";
  setActiveTab: (tab: "fill" | "responses") => void;
  users: Profile[];
  currentUser: Profile;
}) {
  const [values, setValues] = useState<Record<string, FieldAnswer>>(() => getDefaultAnswers(form.fields));
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");
  const [editingSubmissionId, setEditingSubmissionId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, FieldAnswer>>({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [responseFilter, setResponseFilter] = useState("");
  const [responsePage, setResponsePage] = useState(1);
  const [responsePageSize, setResponsePageSize] = useState(10);
  const scopedSubmissions = useMemo(() =>
    canDelete || form.response_access === "all"
      ? submissions
      : submissions.filter((submission) => submission.submitted_by === currentUser.id),
  [canDelete, currentUser.id, form.response_access, submissions]);
  const filteredSubmissions = useMemo(() => {
    const filter = responseFilter.trim().toLowerCase();
    if (!filter) return scopedSubmissions;
    return scopedSubmissions.filter((submission) =>
      friendlyDate(submission.created_at).toLowerCase().includes(filter) ||
      responderName(submission, users, currentUser).toLowerCase().includes(filter) ||
      form.fields.some((field) => formatFieldAnswer(field, submission.data).toLowerCase().includes(filter))
    );
  }, [form.fields, responseFilter, scopedSubmissions, users, currentUser]);
  const pageCount = Math.max(1, Math.ceil(filteredSubmissions.length / responsePageSize));
  const currentPage = Math.min(responsePage, pageCount);
  const pageSubmissions = filteredSubmissions.slice(
    (currentPage - 1) * responsePageSize,
    currentPage * responsePageSize,
  );
  const firstResponseIndex = filteredSubmissions.length ? (currentPage - 1) * responsePageSize + 1 : 0;
  const lastResponseIndex = Math.min(currentPage * responsePageSize, filteredSubmissions.length);
  const visibleFieldIds = getVisibleFieldIds(form.fields, values);
  const visibleEditFieldIds = getVisibleFieldIds(form.fields, editValues);
  const editingSubmission = submissions.find((submission) => submission.id === editingSubmissionId) ?? null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sanitizedValues = sanitizeVisibleAnswers(form.fields, values);
    setValues(sanitizedValues);
    const visibleFieldIds = getVisibleFieldIds(form.fields, sanitizedValues);
    const missing = form.fields.find((field) =>
      visibleFieldIds.has(field.id) &&
      field.required &&
      isMissingAnswer(field, sanitizedValues[field.id])
    );
    if (missing) {
      setLocalError(`“${missing.label}” is required.`);
      return;
    }
    const invalidMobile = form.fields.find((field) =>
      visibleFieldIds.has(field.id) &&
      field.type === "india-mobile" &&
      !field.defaultLocked &&
      !isMissingAnswer(field, sanitizedValues[field.id]) &&
      !isValidIndiaMobile(sanitizedValues[field.id])
    );
    if (invalidMobile) {
      setLocalError(`“${invalidMobile.label}” must be a valid Indian mobile number.`);
      return;
    }
    setLocalError("");
    setSubmitting(true);
    const result = await onSubmit(form, sanitizedValues);
    setSubmitting(false);
    if (result) setValues(getDefaultAnswers(form.fields));
  }

  function startEditing(submission: Submission) {
    setEditingSubmissionId(submission.id);
    setEditValues(
      Object.fromEntries(
        form.fields.filter((field) => field.type !== "age").map((field) => [
          field.id,
          field.defaultLocked && field.defaultValue !== undefined
            ? field.defaultValue
            : field.type === "checkbox"
              ? getCheckboxSelections(submission.data[field.id])
              : String(submission.data[field.id] ?? ""),
        ]),
      ),
    );
    setLocalError("");
  }

  function closeResponseEditor() {
    setEditingSubmissionId(null);
    setLocalError("");
  }

  async function saveEditedResponse(submissionId: string) {
    const sanitizedEditValues = sanitizeVisibleAnswers(form.fields, editValues);
    setEditValues(sanitizedEditValues);
    const visibleEditFieldIds = getVisibleFieldIds(form.fields, sanitizedEditValues);
    const missing = form.fields.find(
      (field) => visibleEditFieldIds.has(field.id) && field.required && isMissingAnswer(field, sanitizedEditValues[field.id]),
    );
    if (missing) {
      setLocalError(`“${missing.label}” is required.`);
      return;
    }
    const invalidMobile = form.fields.find((field) =>
      visibleEditFieldIds.has(field.id) &&
      field.type === "india-mobile" &&
      !field.defaultLocked &&
      !isMissingAnswer(field, sanitizedEditValues[field.id]) &&
      !isValidIndiaMobile(sanitizedEditValues[field.id])
    );
    if (invalidMobile) {
      setLocalError(`“${invalidMobile.label}” must be a valid Indian mobile number.`);
      return;
    }

    setLocalError("");
    setSavingEdit(true);
    const saved = await onUpdateResponse(submissionId, sanitizedEditValues);
    setSavingEdit(false);
    if (saved) setEditingSubmissionId(null);
  }

  return (
    <>
      <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> Back to dashboard</button>
      <section className="form-workspace-heading">
        <div className="form-heading-icon"><FileText size={23} /></div>
        <div className="form-heading-copy"><span className="eyebrow">YOUR FORM</span><h1>{form.title}</h1><p>{form.description || "No description provided."}</p></div>
        {canDelete && <>
          <button className="button button-secondary" onClick={onEdit}><Pencil size={16} /> Edit form</button>
          <button className="button button-danger-outline" onClick={onDelete}><Trash2 size={16} /> Delete</button>
        </>}
      </section>
      <div className="workspace-tabs" role="tablist">
        <button role="tab" aria-selected={activeTab === "fill"} className={activeTab === "fill" ? "selected" : ""} onClick={() => setActiveTab("fill")}><Text size={16} /> Fill out</button>
        <button role="tab" aria-selected={activeTab === "responses"} className={activeTab === "responses" ? "selected" : ""} onClick={() => setActiveTab("responses")}><BarChart3 size={16} /> Responses <span className="tab-count">{submissions.length}</span></button>
      </div>
      {activeTab === "fill" ? (
        <form className="form-preview" onSubmit={handleSubmit}>
          <div className="preview-heading"><div className="preview-mark"><ClipboardList size={19} /></div><div><h2>{form.title}</h2><p>{form.description || "Fill in the details below."}</p></div></div>
          {form.fields.length ? form.fields.filter((field) => visibleFieldIds.has(field.id)).map((field) => field.type === "age" ? (
            <label className="preview-field" key={field.id}>
              <span className="preview-label">{field.label || "Age"}</span>
              <output className="calculated-age">{calculateAge(field.calculatedFrom ? values[field.calculatedFrom] : undefined)}</output>
            </label>
          ) : field.type === "checkbox" ? (
            <CheckboxQuestion
              key={field.id}
              field={field}
              value={values[field.id]}
              disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)}
              onChange={(selection) => setValues((current) => ({ ...current, [field.id]: selection }))}
            />
          ) : (
            <label className="preview-field" key={field.id}>
              <span className="preview-label">{field.label || "Untitled question"}{field.required && <span className="required-star"> *</span>}</span>
              {field.type === "textarea" ? (
                <textarea required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(values[field.id] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))} placeholder="Your answer" rows={3} />
              ) : field.type === "select" ? (
                <select required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(values[field.id] ?? "")} onChange={(event) => setValues((current) => sanitizeVisibleAnswers(form.fields, { ...current, [field.id]: event.target.value }))}>
                  <option value="">Choose an option</option>{(field.options ?? []).map((option, index) => <option value={option} key={`${option}-${index}`}>{option}</option>)}
                </select>
              ) : (
                <input type={field.type === "india-mobile" ? "tel" : field.type} inputMode={field.type === "india-mobile" ? "tel" : undefined} pattern={field.type === "india-mobile" ? indiaMobilePattern : undefined} maxLength={field.type === "india-mobile" ? 10 : undefined} title={field.type === "india-mobile" ? "Enter exactly 10 digits starting with 6–9." : undefined} max={field.type === "date" && form.fields.some((item) => item.type === "age" && item.calculatedFrom === field.id) ? dateInputValue(new Date()) : undefined} required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(values[field.id] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))} placeholder={field.type === "date" ? undefined : field.type === "india-mobile" ? "9876543210" : "Your answer"} />
              )}
            </label>
          )) : <p className="no-form-questions">This form has no questions yet.</p>}
          {localError && <p className="alert alert-error" role="alert">{localError}</p>}
          <div className="preview-footer"><span><ShieldCheck size={15} /> Your response is saved securely.</span><button className="button button-primary" type="submit" disabled={submitting || form.fields.length === 0}>{submitting ? "Submitting…" : "Submit response"}{!submitting && <ArrowRight size={16} />}</button></div>
        </form>
      ) : (
        <section className="responses-panel">
          <div className="responses-panel-heading"><div><h2>Form responses</h2><p>{scopedSubmissions.length} {scopedSubmissions.length === 1 ? "response" : "responses"} collected</p></div><div className="responses-heading-actions"><div className="responses-total"><BarChart3 size={18} /><strong>{scopedSubmissions.length}</strong><span>{canDelete || form.response_access === "all" ? "Total responses" : "My responses"}</span></div></div></div>
          {scopedSubmissions.length ? (
            <>
              <div className="response-table-toolbar">
                <label className="response-filter"><Search size={16} /><input aria-label="Filter responses" placeholder="Filter by responder, date, or answer" value={responseFilter} onChange={(event) => { setResponseFilter(event.target.value); setResponsePage(1); }} />{responseFilter && <button className="icon-button" type="button" title="Clear filter" aria-label="Clear filter" onClick={() => { setResponseFilter(""); setResponsePage(1); }}><X size={15} /></button>}</label>
                <div className="response-toolbar-actions"><span>{filteredSubmissions.length} {filteredSubmissions.length === 1 ? "result" : "results"}</span><button className="button button-secondary" type="button" disabled={!filteredSubmissions.length} onClick={() => exportResponsesAsExcel(form, filteredSubmissions, scopedSubmissions, users, currentUser)}><Download size={15} /> Export Excel</button></div>
              </div>
              <div className="responses-table-wrap response-table-scroll">
                <table className="responses-table response-data-table">
                  <thead><tr><th>RESPONSE</th><th>RESPONDER</th><th>SUBMITTED</th>{form.fields.map((field) => <th key={field.id}>{field.label || "Untitled question"}</th>)}<th>ACTIONS</th></tr></thead>
                  <tbody>
                    {pageSubmissions.map((submission) => {
                      const responseNumber = submissions.length - submissions.findIndex((item) => item.id === submission.id);
                      return (
                          <tr key={submission.id}>
                            <td className="response-number-cell">{String(responseNumber).padStart(2, "0")}</td>
                            <td className="response-answer-cell">{responderName(submission, users, currentUser)}</td>
                            <td className="date-cell">{friendlyDate(submission.created_at)}</td>
                            {form.fields.map((field) => <td className="response-answer-cell" key={field.id}>{formatFieldAnswer(field, submission.data)}</td>)}
                            <td>
                              <div className="response-row-actions">
                                <>
                                  <button className="text-button" onClick={() => startEditing(submission)}><Pencil size={14} /> Edit</button>
                                  {canDelete && <button className="text-button user-delete-action" onClick={() => onDeleteResponse(submission)}><Trash2 size={14} /> Delete</button>}
                                </>
                              </div>
                            </td>
                          </tr>
                      );
                    })}
                    {!pageSubmissions.length && <tr><td className="response-filter-empty" colSpan={form.fields.length + 4}>No responses match this filter.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="response-table-footer">
                <span>Showing {firstResponseIndex}–{lastResponseIndex} of {filteredSubmissions.length}</span>
                <label className="response-page-size">Rows per page<select value={responsePageSize} onChange={(event) => { setResponsePageSize(Number(event.target.value)); setResponsePage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label>
                <div className="response-pagination"><button className="button button-secondary" disabled={currentPage <= 1} onClick={() => setResponsePage(currentPage - 1)}><ArrowLeft size={14} /> Previous</button><span>Page {currentPage} of {pageCount}</span><button className="button button-secondary" disabled={currentPage >= pageCount} onClick={() => setResponsePage(currentPage + 1)}>Next <ArrowRight size={14} /></button></div>
              </div>
            </>
          ) : <div className="empty-state responses-empty"><div className="empty-icon"><BarChart3 size={24} /></div><h3>No responses yet</h3><p>Once this form is submitted, responses will appear here.</p><button className="button button-primary" onClick={() => setActiveTab("fill")}><ArrowRight size={16} /> Fill out form</button></div>}
        </section>
      )}
      {activeTab === "responses" && editingSubmission && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeResponseEditor(); }}>
          <section className="builder-modal response-editor-modal" role="dialog" aria-modal="true" aria-labelledby="response-editor-title">
            <header className="modal-header">
              <div><span className="eyebrow">FORM RESPONSE</span><h2 id="response-editor-title">Edit response</h2></div>
              <button className="icon-button" type="button" onClick={closeResponseEditor} aria-label="Close response editor" disabled={savingEdit}><X size={20} /></button>
            </header>
            <form onSubmit={(event) => { event.preventDefault(); void saveEditedResponse(editingSubmission.id); }}>
              <div className="builder-scroll response-editor-fields">
                {form.fields.filter((field) => visibleEditFieldIds.has(field.id)).map((field) => field.type === "age" ? (
                  <label className="preview-field" key={field.id}>
                    <span className="preview-label">{field.label || "Age"}</span>
                    <output className="calculated-age">{calculateAge(field.calculatedFrom ? editValues[field.calculatedFrom] : undefined)}</output>
                  </label>
                ) : field.type === "checkbox" ? (
                  <CheckboxQuestion key={field.id} field={field} value={editValues[field.id]} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} onChange={(selection) => setEditValues((current) => ({ ...current, [field.id]: selection }))} />
                ) : (
                  <label className="preview-field" key={field.id}>
                    <span className="preview-label">{field.label}{field.required && <span className="required-star"> *</span>}</span>
                    {field.type === "textarea" ? (
                      <textarea required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(editValues[field.id] ?? "")} onChange={(event) => setEditValues((current) => ({ ...current, [field.id]: event.target.value }))} rows={3} />
                    ) : field.type === "select" ? (
                      <select required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(editValues[field.id] ?? "")} onChange={(event) => setEditValues((current) => sanitizeVisibleAnswers(form.fields, { ...current, [field.id]: event.target.value }))}>
                        <option value="">Choose an option</option>{(field.options ?? []).map((option, optionIndex) => <option value={option} key={`${option}-${optionIndex}`}>{option}</option>)}
                      </select>
                    ) : (
                      <input type={field.type === "india-mobile" ? "tel" : field.type} inputMode={field.type === "india-mobile" ? "tel" : undefined} pattern={field.type === "india-mobile" ? indiaMobilePattern : undefined} maxLength={field.type === "india-mobile" ? 10 : undefined} title={field.type === "india-mobile" ? "Enter exactly 10 digits starting with 6–9." : undefined} max={field.type === "date" && form.fields.some((item) => item.type === "age" && item.calculatedFrom === field.id) ? dateInputValue(new Date()) : undefined} required={field.required} disabled={Boolean(field.defaultLocked && field.defaultValue !== undefined)} value={String(editValues[field.id] ?? "")} onChange={(event) => setEditValues((current) => ({ ...current, [field.id]: event.target.value }))} placeholder={field.type === "india-mobile" ? "9876543210" : undefined} />
                    )}
                  </label>
                ))}
                {localError && <p className="alert alert-error" role="alert">{localError}</p>}
              </div>
              <footer className="builder-footer">
                <button className="button button-secondary" type="button" onClick={closeResponseEditor} disabled={savingEdit}>Cancel</button>
                <button className="button button-primary" type="submit" disabled={savingEdit}>{savingEdit ? "Saving…" : "Save response"}{!savingEdit && <Check size={16} />}</button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

export default App;
