/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "react-router";
import { AddOutline, EpicOutline, SearchOutline } from "@makeplane/propel/icons";
import { Badge } from "@makeplane/propel/components/badge";
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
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
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useIssueType } from "../../hooks/use-issue-type";
import { useProTranslation } from "../../i18n";
import type { TProjectEpicCreatePayload } from "../../types";
import { isProjectIssueTypeEnabled } from "../../types";
import { EpicCreateModal } from "./epic-create-modal";

type TEpicStateFilter = "" | "started" | "completed";

function ProjectEpicsPage() {
  const { workspaceSlug, projectId } = useParams();
  const slug = workspaceSlug ?? "";
  const pid = projectId ?? "";

  const { pt } = useProTranslation();
  const { getProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();
  const { getProjectEpics, isLoadingEpics, fetchProjectEpics, createProjectEpic } = useIssueType();

  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<TEpicStateFilter>("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const project = getProjectById(pid);
  const isEnabled = isProjectIssueTypeEnabled(project);
  const epics = pid ? getProjectEpics(pid) : [];
  const isLoading = pid ? isLoadingEpics(pid) : false;

  const canCreateEpic = allowPermissions(
    [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
    EUserPermissionsLevel.PROJECT,
    slug,
    pid
  );

  useEffect(() => {
    if (!slug || !pid || !isEnabled) return;
    const timer = setTimeout(() => {
      void fetchProjectEpics(slug, pid, {
        search: searchQuery.trim() || undefined,
        state_group: stateFilter || undefined,
      }).catch(() => undefined);
    }, 150);
    return () => clearTimeout(timer);
  }, [slug, pid, isEnabled, searchQuery, stateFilter, fetchProjectEpics]);

  const handleCreateEpic = async (payload: TProjectEpicCreatePayload) => {
    if (!slug || !pid) return;
    try {
      await createProjectEpic(slug, pid, payload);
      setToast({ type: "success", title: pt("epics.created_success") });
    } catch (error) {
      setToast({ type: "error", title: pt("epics.action_error") });
      throw error;
    }
  };

  const pageTitle = project?.name ? `${project.name} - ${pt("epics.title")}` : pt("epics.title");

  const header = (
    <Header>
      <Header.LeftItem>
        <Breadcrumbs>
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink
                label={pt("epics.title")}
                icon={<EpicOutline className="size-4 text-tertiary" />}
              />
            }
          />
        </Breadcrumbs>
        <Badge variant="brand" size="xs" label={pt("pro.badge")} />
      </Header.LeftItem>
      {isEnabled && canCreateEpic && (
        <Header.RightItem>
          <Button
            variant="primary"
            size="sm"
            stretch="auto"
            type="button"
            icon={<Icon icon={AddOutline} />}
            label={pt("epics.add_epic")}
            onClick={() => setIsCreateModalOpen(true)}
          />
        </Header.RightItem>
      )}
    </Header>
  );

  return (
    <>
      <EpicCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateEpic}
      />

      <PageHead title={pageTitle} />
      <AppHeader header={header} />

      <ContentWrapper>
        {!isEnabled ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-subtle bg-layer-2 p-12 text-center">
            <EpicOutline className="size-8 text-tertiary" />
            <h4 className="text-body-md-semibold text-primary">{pt("epics.disabled_title")}</h4>
            <p className="max-w-md text-body-xs-regular text-tertiary">{pt("epics.disabled_description")}</p>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-5 pb-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-1.5">
                <Button
                  variant={stateFilter === "" ? "primary" : "secondary"}
                  size="sm"
                  stretch="auto"
                  type="button"
                  label={pt("epics.filter_all")}
                  onClick={() => setStateFilter("")}
                />
                <Button
                  variant={stateFilter === "started" ? "primary" : "secondary"}
                  size="sm"
                  stretch="auto"
                  type="button"
                  label={pt("epics.filter_started")}
                  onClick={() => setStateFilter("started")}
                />
                <Button
                  variant={stateFilter === "completed" ? "primary" : "secondary"}
                  size="sm"
                  stretch="auto"
                  type="button"
                  label={pt("epics.filter_completed")}
                  onClick={() => setStateFilter("completed")}
                />
              </div>

              <div className="w-full sm:w-64">
                <InputGroup size="md">
                  <Icon icon={SearchOutline} tint="placeholder" />
                  <Input
                    size="md"
                    type="text"
                    placeholder={pt("epics.search_placeholder")}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </InputGroup>
              </div>
            </div>

            {isLoading && epics.length === 0 ? (
              <div className="rounded-xl border border-subtle bg-layer-2 p-10 text-center text-body-sm-regular text-tertiary">
                {pt("epics.loading")}
              </div>
            ) : epics.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-subtle bg-layer-2 p-12 text-center">
                <EpicOutline className="size-8 text-tertiary" />
                <h4 className="text-body-md-semibold text-primary">{pt("epics.empty_title")}</h4>
                <p className="max-w-md text-body-xs-regular text-tertiary">{pt("epics.empty_description")}</p>
                {canCreateEpic && (
                  <Button
                    variant="primary"
                    size="sm"
                    stretch="auto"
                    type="button"
                    icon={<Icon icon={AddOutline} />}
                    label={pt("epics.add_epic")}
                    onClick={() => setIsCreateModalOpen(true)}
                  />
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {epics.map((epic) => (
                  <div
                    key={epic.id}
                    className="flex flex-col gap-3 rounded-xl border border-subtle bg-layer-2 p-4 transition-colors hover:border-strong"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <Badge variant="brand" size="xs" label={epic.identifier} />
                          {epic.state_detail && (
                            <span className="flex items-center gap-1 text-caption-md-regular text-tertiary">
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: epic.state_detail.color || "#64748b" }}
                              />
                              {epic.state_detail.name}
                            </span>
                          )}
                        </div>
                        <Link
                          href={`/${slug}/projects/${pid}/issues/${epic.id}/`}
                          className="truncate text-body-md-semibold text-primary hover:underline"
                        >
                          {epic.name}
                        </Link>
                      </div>
                      <span className="shrink-0 text-body-sm-semibold text-primary">
                        {epic.completion_percentage}%
                      </span>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-layer-1">
                      <div
                        className="h-full bg-accent-primary transition-all"
                        style={{ width: `${epic.completion_percentage}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-caption-md-regular text-tertiary">
                      <span>
                        {epic.completed_sub_issues_count} / {epic.sub_issues_count} {pt("epics.child_items_suffix")}
                      </span>
                      {(epic.start_date || epic.target_date) && (
                        <span>
                          {epic.start_date ? renderFormattedDate(new Date(epic.start_date), "MMM d, yyyy") : "-"} →{" "}
                          {epic.target_date ? renderFormattedDate(new Date(epic.target_date), "MMM d, yyyy") : "-"}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ContentWrapper>
    </>
  );
}

export default observer(ProjectEpicsPage);
