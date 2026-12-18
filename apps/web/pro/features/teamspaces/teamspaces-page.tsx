/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "react-router";
import { AddOutline, DeleteOutline, EditOutline, LockOutline, MembersOutline, SearchOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input, InputGroup } from "@makeplane/propel/components/input";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { PageHead } from "@/components/core/page-title";
import { useWorkspace } from "@/hooks/store/use-workspace";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import { useTeamspace } from "../../hooks/use-teamspace";
import { useProTranslation } from "../../i18n";
import type { TWorkspaceTeamspace, TWorkspaceTeamspacePayload } from "../../types";
import { TeamspaceModal } from "./teamspace-modal";

function WorkspaceTeamspacesPage() {
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug ?? "";
  const { pt } = useProTranslation();
  const { currentWorkspace } = useWorkspace();
  const { data: currentUser } = useUser();
  const { allowPermissions } = useUserPermissions();
  const { teamspaces, isLoading, fetchTeamspaces, createTeamspace, updateTeamspace, deleteTeamspace } = useTeamspace();

  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTeamspace, setEditingTeamspace] = useState<TWorkspaceTeamspace | null>(null);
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
      void fetchTeamspaces(slug, { search: searchQuery.trim() || undefined }).catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [slug, searchQuery, fetchTeamspaces]);

  const handleModalSubmit = async (payload: TWorkspaceTeamspacePayload) => {
    if (!slug) return;
    try {
      if (editingTeamspace) {
        await updateTeamspace(slug, editingTeamspace.id, payload);
        setToast({ type: "success", title: pt("teamspaces.updated_success") });
      } else {
        await createTeamspace(slug, payload);
        setToast({ type: "success", title: pt("teamspaces.created_success") });
      }
    } catch (error) {
      setToast({ type: "error", title: pt("teamspaces.action_error") });
      throw error;
    }
  };

  const handleDelete = async (teamspaceId: string) => {
    if (!slug) return;
    setDeletingId(teamspaceId);
    try {
      await deleteTeamspace(slug, teamspaceId);
      setToast({ type: "success", title: pt("teamspaces.deleted_success") });
    } catch {
      setToast({ type: "error", title: pt("teamspaces.action_error") });
    } finally {
      setDeletingId(null);
    }
  };

  const pageTitle = currentWorkspace?.name
    ? `${currentWorkspace.name} - ${pt("teamspaces.title")}`
    : pt("teamspaces.title");

  const header = (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs>
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={pt("teamspaces.title")}
                icon={<MembersOutline className="size-4 text-tertiary" />}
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
            label={pt("teamspaces.add_button")}
            onClick={() => {
              setEditingTeamspace(null);
              setIsModalOpen(true);
            }}
          />
        </Header.RightItem>
      )}
    </Header>
  );

  return (
    <>
      <TeamspaceModal
        isOpen={isModalOpen}
        editingTeamspace={editingTeamspace}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTeamspace(null);
        }}
        onSubmit={handleModalSubmit}
      />

      <PageHead title={pageTitle} />
      <AppHeader header={header} />

      <ContentWrapper>
        <div className="flex w-full flex-col gap-5 pb-8">
          <div className="flex justify-end">
            <div className="w-full sm:w-64">
              <InputGroup size="md">
                <Icon icon={SearchOutline} tint="placeholder" />
                <Input
                  size="md"
                  type="text"
                  placeholder={pt("teamspaces.search_placeholder")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </InputGroup>
            </div>
          </div>

          {isLoading && teamspaces.length === 0 ? (
            <div className="rounded-xl border border-subtle bg-layer-2 p-10 text-center text-body-sm-regular text-tertiary">
              {pt("teamspaces.loading")}
            </div>
          ) : teamspaces.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-subtle bg-layer-2 p-12 text-center">
              <MembersOutline className="size-8 text-tertiary" />
              <h4 className="text-body-md-semibold text-primary">{pt("teamspaces.empty_title")}</h4>
              <p className="max-w-md text-body-xs-regular text-tertiary">{pt("teamspaces.empty_description")}</p>
              {canCreate && (
                <Button
                  variant="primary"
                  size="sm"
                  stretch="auto"
                  type="button"
                  icon={<Icon icon={AddOutline} />}
                  label={pt("teamspaces.add_button")}
                  onClick={() => {
                    setEditingTeamspace(null);
                    setIsModalOpen(true);
                  }}
                />
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {teamspaces.map((ts) => {
                const canManage =
                  isWorkspaceAdmin ||
                  (currentUser?.id !== undefined &&
                    (ts.lead_id === currentUser.id || ts.created_by === currentUser.id));

                return (
                  <div
                    key={ts.id}
                    className="flex flex-col gap-3 rounded-xl border border-subtle bg-layer-2 p-4 transition-colors hover:border-strong"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <h4 className="truncate text-body-md-semibold text-primary">{ts.name}</h4>
                          {ts.is_private && <LockOutline className="size-3.5 shrink-0 text-tertiary" />}
                        </div>
                        {ts.description && (
                          <p className="line-clamp-2 text-body-xs-regular text-tertiary">{ts.description}</p>
                        )}
                      </div>
                      {canManage && (
                        <div className="flex shrink-0 items-center gap-1">
                          <IconButton
                            variant="ghost"
                            size="xs"
                            aria-label={pt("time_tracking.edit")}
                            icon={<Icon icon={EditOutline} size="sm" />}
                            onClick={() => {
                              setEditingTeamspace(ts);
                              setIsModalOpen(true);
                            }}
                          />
                          <IconButton
                            variant="ghost"
                            size="xs"
                            disabled={deletingId === ts.id}
                            aria-label={pt("time_tracking.delete")}
                            icon={<Icon icon={DeleteOutline} size="sm" />}
                            onClick={() => {
                              void handleDelete(ts.id);
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-4 text-caption-md-regular text-tertiary">
                      <span>
                        {ts.member_count} {pt("teamspaces.members_suffix")}
                      </span>
                      <span>
                        {ts.project_count} {pt("teamspaces.projects_suffix")}
                      </span>
                    </div>

                    {ts.projects.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 border-t border-subtle pt-2.5">
                        {ts.projects.map((proj) => (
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

export default observer(WorkspaceTeamspacesPage);
