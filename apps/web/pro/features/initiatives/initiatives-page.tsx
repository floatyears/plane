/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "react-router";
import { AddOutline, DeleteOutline, EditOutline, FolderOutline, SearchOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useInitiative } from "../../hooks/use-initiative";
import { useProTranslation } from "../../i18n";
import type { TInitiativeState, TWorkspaceInitiative, TWorkspaceInitiativePayload } from "../../types";
import { InitiativeModal } from "./initiative-modal";

const STATE_TABS: Array<{
  value: TInitiativeState | "";
  labelKey:
    | "epics.filter_all"
    | "initiatives.state_planned"
    | "initiatives.state_active"
    | "initiatives.state_completed";
}> = [
  { value: "", labelKey: "epics.filter_all" },
  { value: "PLANNED", labelKey: "initiatives.state_planned" },
  { value: "ACTIVE", labelKey: "initiatives.state_active" },
  { value: "COMPLETED", labelKey: "initiatives.state_completed" },
];

function WorkspaceInitiativesPage() {
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug ?? "";
  const { pt } = useProTranslation();
  const { currentWorkspace } = useWorkspace();
  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const { initiatives, isLoading, fetchInitiatives, createInitiative, updateInitiative, deleteInitiative } =
    useInitiative();

  const [stateFilter, setStateFilter] = useState<TInitiativeState | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInitiative, setEditingInitiative] = useState<TWorkspaceInitiative | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canCreate = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.WORKSPACE,
    slug
  );
  const isWorkspaceAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, slug);

  useEffect(() => {
    if (!slug) return;
    const timer = setTimeout(() => {
      void fetchInitiatives(slug, {
        state: stateFilter || undefined,
        search: searchQuery.trim() || undefined,
      }).catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [slug, stateFilter, searchQuery, fetchInitiatives]);

  const handleModalSubmit = async (payload: TWorkspaceInitiativePayload) => {
    if (!slug) return;
    try {
      if (editingInitiative) {
        await updateInitiative(slug, editingInitiative.id, payload);
        setToast({ type: "success", title: pt("initiatives.updated_success") });
      } else {
        await createInitiative(slug, payload);
        setToast({ type: "success", title: pt("initiatives.created_success") });
      }
    } catch (error) {
      setToast({ type: "error", title: pt("initiatives.action_error") });
      throw error;
    }
  };

  const handleDelete = async (initiativeId: string) => {
    if (!slug) return;
    setDeletingId(initiativeId);
    try {
      await deleteInitiative(slug, initiativeId);
      setToast({ type: "success", title: pt("initiatives.deleted_success") });
    } catch {
      setToast({ type: "error", title: pt("initiatives.action_error") });
    } finally {
      setDeletingId(null);
    }
  };

  const pageTitle = currentWorkspace?.name
    ? `${currentWorkspace.name} - ${pt("initiatives.title")}`
    : pt("initiatives.title");

  const header = (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs>
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={pt("initiatives.title")}
                icon={<FolderOutline className="size-4 text-tertiary" />}
              />
            }
          />
        </Breadcrumbs>
        <Badge variant="brand" size="xs" label={pt("pro.badge")} />
      </Header.LeftItem>
      {canCreate && (
        <Header.RightItem>
          <Button
            variant="primary"
            size="sm"
            stretch="auto"
            type="button"
            icon={<Icon icon={AddOutline} />}
            label={pt("initiatives.add_button")}
            onClick={() => {
              setEditingInitiative(null);
              setIsModalOpen(true);
            }}
          />
        </Header.RightItem>
      )}
    </Header>
  );

  return (
    <>
      <InitiativeModal
        isOpen={isModalOpen}
        editingInitiative={editingInitiative}
        onClose={() => {
          setIsModalOpen(false);
          setEditingInitiative(null);
        }}
        onSubmit={handleModalSubmit}
      />

      <PageHead title={pageTitle} />
      <AppHeader header={header} />

      <ContentWrapper>
        <div className="flex w-full flex-col gap-5 pb-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              {STATE_TABS.map((tab) => (
                <Button
                  key={tab.value || "all"}
                  variant={stateFilter === tab.value ? "primary" : "secondary"}
                  size="sm"
                  stretch="auto"
                  type="button"
                  label={pt(tab.labelKey)}
                  onClick={() => setStateFilter(tab.value)}
                />
              ))}
            </div>
            <div className="w-full sm:w-64">
              <InputGroup size="md">
                <Icon icon={SearchOutline} tint="placeholder" />
                <Input
                  size="md"
                  type="text"
                  placeholder={pt("initiatives.search_placeholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </InputGroup>
            </div>
          </div>

          {isLoading && initiatives.length === 0 ? (
            <div className="rounded-xl border border-subtle bg-layer-2 p-10 text-center text-body-sm-regular text-tertiary">
              {pt("initiatives.loading")}
            </div>
          ) : initiatives.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-subtle bg-layer-2 p-12 text-center">
              <FolderOutline className="size-8 text-tertiary" />
              <h4 className="text-body-md-semibold text-primary">{pt("initiatives.empty_title")}</h4>
              <p className="max-w-md text-body-xs-regular text-tertiary">{pt("initiatives.empty_description")}</p>
              {canCreate && (
                <Button
                  variant="primary"
                  size="sm"
                  stretch="auto"
                  type="button"
                  icon={<Icon icon={AddOutline} />}
                  label={pt("initiatives.add_button")}
                  onClick={() => {
                    setEditingInitiative(null);
                    setIsModalOpen(true);
                  }}
                />
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {initiatives.map((item) => {
                const canManage =
                  isWorkspaceAdmin ||
                  (currentUser?.id !== undefined &&
                    (item.lead_id === currentUser.id || item.created_by === currentUser.id));

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-xl border border-subtle bg-layer-2 p-4 transition-colors hover:border-strong"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <Badge variant={item.state === "ACTIVE" ? "brand" : "neutral"} size="xs" label={item.state} />
                          <span className="text-caption-md-semibold text-primary">{item.completion_percentage}%</span>
                        </div>
                        <h4 className="truncate text-body-md-semibold text-primary">{item.name}</h4>
                      </div>
                      {canManage && (
                        <div className="flex shrink-0 items-center gap-1">
                          <IconButton
                            variant="ghost"
                            size="xs"
                            aria-label={pt("time_tracking.edit")}
                            icon={<Icon icon={EditOutline} size="sm" />}
                            onClick={() => {
                              setEditingInitiative(item);
                              setIsModalOpen(true);
                            }}
                          />
                          <IconButton
                            variant="ghost"
                            size="xs"
                            disabled={deletingId === item.id}
                            aria-label={pt("time_tracking.delete")}
                            icon={<Icon icon={DeleteOutline} size="sm" />}
                            onClick={() => {
                              void handleDelete(item.id);
                            }}
                          />
                        </div>
                      )}
                    </div>

                    {item.description && (
                      <p className="line-clamp-2 text-body-xs-regular text-tertiary">{item.description}</p>
                    )}

                    <div className="h-2 w-full overflow-hidden rounded-full bg-layer-1">
                      <div
                        className="h-full bg-accent-primary transition-all"
                        style={{ width: `${item.completion_percentage}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-caption-md-regular text-tertiary">
                      <span>
                        {item.completed_issues} / {item.total_issues} {pt("active_cycles.completed_label")}
                      </span>
                      {(item.start_date || item.end_date) && (
                        <span>
                          {item.start_date ? renderFormattedDate(new Date(item.start_date), "MMM d, yyyy") : "-"} →{" "}
                          {item.end_date ? renderFormattedDate(new Date(item.end_date), "MMM d, yyyy") : "-"}
                        </span>
                      )}
                    </div>

                    {item.projects.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 border-t border-subtle pt-2.5">
                        {item.projects.map((proj) => (
                          <Link
                            key={proj.id}
                            href={`/${slug}/projects/${proj.id}/issues/`}
                            className="rounded-md border border-subtle bg-layer-1 px-2 py-0.5 text-caption-sm-medium text-secondary hover:border-strong hover:text-primary"
                          >
                            {proj.identifier} · {proj.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ContentWrapper>
    </>
  );
}

export default observer(WorkspaceInitiativesPage);
