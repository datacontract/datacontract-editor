import {createElement, Fragment, memo} from 'react';
import {Trans, useTranslation} from 'react-i18next';
import Tags from '../../ui/Tags.jsx';
import Tooltip from '../../ui/Tooltip.jsx';
import LockClosedIcon from '../../ui/icons/LockClosedIcon.jsx';
import QuestionMarkCircleIcon from '../../ui/icons/QuestionMarkCircleIcon.jsx';
import InfoIcon from '../../ui/icons/InfoIcon.jsx';
import {getQualityCheckIcon, normalizeQualityDimension} from '../../ui/icons/QualityCheckIcons.jsx';
import AuthoritativeDefinitionsPreview from '../../ui/AuthoritativeDefinitionsPreview.jsx';
import CustomPropertiesPreview from '../../ui/CustomPropertiesPreview.jsx';
import {ContextDisclosure} from './ContextSection.jsx';
import {useEditorStore} from "../../../store.js";
import {useShallow} from "zustand/react/shallow";
import {useCustomization, useHiddenCustomPropertyNames} from "../../../hooks/useCustomization.js";
import {useInheritedDefinition} from "../../../hooks/useInheritedDefinition.js";
import {
	formatEnumValues,
	formatExample,
	formatRelationship,
	formatSynonyms,
	resolveChildProperties,
	resolvePropertyTypeInfo,
	resolveQualityCheckRows,
	resolveTypeDetailRows,
} from "../../../utils/previewSchemaUtils.js";
import {
	argumentsOf,
	checkIdOf,
	customQualityCheckProblems,
	fillCheckDescription,
	findCustomQualityCheck,
	formatArguments,
	isPreDefinedRule,
} from "../../../utils/customQualityChecks.js";

const pillClassName = 'inline-flex items-center rounded-md bg-gray-50 px-1 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10';
const deprecatedPillClassName = 'inline-flex items-center rounded-md bg-amber-50 px-1 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20';

const formatCustomValue = (value) => (value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value));

// A quality check as a pill with the details Entropy Data's contract page shows in its tooltip. A rule that uses a
// custom quality check shows the check's name, description, dimension and expected result unless it sets its own.
const QualityCheckPill = ({ qualityCheck: rule, tableName, columnName }) => {
	const { t } = useTranslation();
	const customQualityChecks = useEditorStore((state) => state.editorConfig?.customQualityChecks ?? null);
	let qualityCheck = rule;
	let title = rule.name;
	let customRows = [];
	let check = null;
	let problem = null;
	if (isPreDefinedRule(rule)) {
		const { engine, implementation, ...ownFields } = rule; // eslint-disable-line no-unused-vars
		const id = checkIdOf(rule);
		const args = argumentsOf(rule);
		check = findCustomQualityCheck(customQualityChecks, id);
		const hasOwnExpectedResult = Object.keys(ownFields).some((key) => key.startsWith('must'));
		qualityCheck = {
			dimension: check?.dimension,
			...(check?.expectedResult && !hasOwnExpectedResult ? { [check.expectedResult.comparator]: check.expectedResult.value } : {}),
			...ownFields,
			description: rule.description || fillCheckDescription(check, args, { table: tableName, column: columnName }),
		};
		title = rule.name || check?.name || (id ? `${check?.id ?? id}(${formatArguments(args)})` : '');
		problem = customQualityCheckProblems(rule, customQualityChecks, columnName ? 'property' : 'schema')[0] ?? null;
		customRows = [
			['qualityCustomQualityCheck', check?.id ?? id],
			['qualityCheckArguments', Object.keys(args).length > 0 ? formatArguments(args) : undefined],
			['qualityError', problem ? t(`quality.customQualityCheck.problem.${problem.key}`, problem.values) : undefined],
		];
	}
	const dimension = normalizeQualityDimension(qualityCheck.dimension);
	const rows = resolveQualityCheckRows(qualityCheck, customRows);
	const tooltipContent = (
		<div className="space-y-1">
			{qualityCheck.description && <div className="font-medium">{qualityCheck.description}</div>}
			{rows.map(({ key, value }) => {
				if (key === 'qualityCheckArguments') {
					return (
						<div key={key} className="text-gray-300 break-words">
							<Trans i18nKey="preview.schema.qualityCheckArguments" values={{ value }} components={{ mono: <span className="font-mono" /> }} />
						</div>
					);
				}
				const shown = key === 'qualityDimension' && dimension ? t(`preview.schema.dimensionLabels.${dimension}`) : value;
				return (
					<div key={key} className={`${key === 'qualityError' ? 'text-red-300' : 'text-gray-300'} break-words`}>
						{t(`preview.schema.${key}`, { value: shown })}
					</div>
				);
			})}
		</div>
	);
	const badgeClassName = `inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset mr-1 mt-1 ${problem
		? 'bg-red-50 text-red-700 ring-red-600/20'
		: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/20'}`;
	const badgeContent = (
		<>
			{createElement(getQualityCheckIcon(qualityCheck), { className: 'w-3 h-3' })}
			{title || t('preview.schema.qualityCheck')}
		</>
	);
	return (
		<Tooltip content={tooltipContent}>
			{check?.href ? (
				<a href={check.href} target="_blank" rel="noopener noreferrer" className={`${badgeClassName} cursor-pointer hover:underline`}>
					{badgeContent}
				</a>
			) : (
				<span className={badgeClassName}>{badgeContent}</span>
			)}
		</Tooltip>
	);
};

// A relationship as a pill: "type → target", custom properties in the tooltip
const RelationshipPill = ({ relationship, showFrom = false }) => {
	const { type, from, to } = formatRelationship(relationship);
	if (!to) return null;
	const customProperties = Array.isArray(relationship.customProperties) ? relationship.customProperties : [];
	const pill = (
		<span className={`${pillClassName} mr-1 mt-1 font-mono`}>
			{showFrom && from ? `${from} → ${to}` : `→ ${to}`}
			{type && <span className="ml-1 font-sans text-gray-500">({type})</span>}
		</span>
	);
	if (customProperties.length === 0) return pill;
	return (
		<Tooltip content={
			<div className="space-y-1">
				{customProperties.map((customProperty, index) => (
					<div key={index} className="text-gray-300 break-all">{customProperty.property}: {formatCustomValue(customProperty.value)}</div>
				))}
			</div>
		}>
			{pill}
		</Tooltip>
	);
};

// One line of values; per-entry details (description, source, status) in the tooltip
const ValuesLine = ({ text, details, className = '' }) => {
	if (details.length === 0) return <div className={className}>{text}</div>;
	return (
		<div className={className}>
			<Tooltip content={
				<div className="space-y-1">
					{details.map((detail, index) => <div key={index} className="break-words">{detail}</div>)}
				</div>
			} className="inline cursor-help">
				<span className="underline decoration-dotted decoration-gray-400 underline-offset-2">{text}</span>
			</Tooltip>
		</div>
	);
};

const synonymDetails = (synonyms) => (Array.isArray(synonyms) ? synonyms : [])
	.filter((entry) => entry && typeof entry === 'object' && entry.synonym && (entry.description || entry.source || entry.status))
	.map((entry) => [entry.synonym, entry.status && `(${entry.status})`, entry.source, entry.description].filter(Boolean).join(' · '));

const enumDetails = (values) => (Array.isArray(values) ? values : [])
	.filter((entry) => entry && typeof entry === 'object' && entry.value !== undefined && entry.description)
	.map((entry) => `${entry.value}: ${entry.description}`);

const SynonymsLine = ({ synonyms, className = '' }) => {
	const { t } = useTranslation();
	const labels = formatSynonyms(synonyms);
	if (labels.length === 0) return null;
	return <ValuesLine text={t('preview.schema.synonyms', { value: labels.join(', ') })} details={synonymDetails(synonyms)} className={className} />;
};

// Memoized property row component
const SchemaProperty = ({ property, propertyName, schemaName, indent = 0 }) => {
	const { t } = useTranslation();
	const hiddenNames = useHiddenCustomPropertyNames('schema.properties');
	const { customProperties: customPropertyConfigs } = useCustomization('schema.properties');
	const { definitionData: propDefinition } = useInheritedDefinition(property?.authoritativeDefinitions);
	const childProperties = resolveChildProperties(property);
	const hasChildren = childProperties !== null;

	return (
		<Fragment key={`${schemaName}-${propertyName}`}>
			<tr className="print:break-inside-avoid-page">
				<td className="py-2 pl-4 pr-2 text-sm font-medium text-gray-900 sm:pl-6 w-fit flex">
					<span style={{ paddingLeft: `${Math.max(0, indent - 1) * 1.25}rem` }}>
						{indent > 0 && <span className="mr-1">↳</span>}
					</span>
					<div>
						{property.businessName ? (
							<>
								<span>{property.businessName}</span>
								<br/>
							</>
						) : propDefinition?.businessName ? (
							<>
								<span className="text-blue-400" title={t('preview.schema.inheritedFromSemantic')}>{propDefinition.businessName}</span>
								<br/>
							</>
						) : null}
						<span className="font-mono">{propertyName}{property.items != null && "[]"}
							{property.physicalName && (
								<Tooltip content={property.physicalName}>
									<QuestionMarkCircleIcon className="size-3 ml-1 text-gray-400 hover:text-gray-500 cursor-pointer" />
								</Tooltip>
							)}
						</span>
					</div>
				</td>
				<td className="px-1 py-2 text-sm text-gray-500 w-fit">
					{(() => {
						const { effectiveLogicalType, isLogicalTypeInherited, physicalType } = resolvePropertyTypeInfo(property, propDefinition);

						const rows = resolveTypeDetailRows(property, propDefinition).map(({ key, value }) =>
							t(`preview.schema.${key}`, { value: typeof value === 'boolean' ? (value ? t('preview.schema.yes') : t('preview.schema.no')) : value }));
						if (isLogicalTypeInherited) rows.push(t('preview.schema.inheritedFromSemantic'));

						// Only show the tooltip when there's metadata beyond the logical type
						// itself; when shown, lead with the logical type as the first line.
						const tooltipRows = rows.length > 0
							? [t('preview.schema.logicalType', { value: effectiveLogicalType }), ...rows]
							: [];

						const logicalPill = (
							<div
								className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-600 ring-1 ring-inset ring-blue-500/10 mr-1 mb-1">
								<span>{effectiveLogicalType}</span>
								{tooltipRows.length > 0 && <InfoIcon className="size-3.5 text-blue-500 cursor-pointer" />}
							</div>
						);

						return (
							<>
								{effectiveLogicalType && (
									tooltipRows.length > 0 ? (
										<Tooltip content={
											<div className="space-y-1">
												{tooltipRows.map((row, i) => (
													<div key={i} className="text-gray-300">{row}</div>
												))}
											</div>
										} className="inline-flex cursor-pointer">
											{logicalPill}
										</Tooltip>
									) : logicalPill
								)}
								{!effectiveLogicalType && physicalType && (
									<div
										className="inline-flex items-center rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10 mr-1 mb-1">
										<span>{physicalType}</span>
									</div>
								)}
								{!effectiveLogicalType && !physicalType && property.type && (
									<div
										className="inline-flex items-center rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">
										<span>{property.type}</span>
									</div>
								)}
							</>
						);
					})()}
				</td>
				<td className="px-3 py-2 text-sm text-gray-500">
					{property.description ? (
						<div>{property.description}</div>
					) : propDefinition?.description ? (
						<div className="text-blue-400" title={t('preview.schema.inheritedFromSemantic')}>{propDefinition.description}</div>
					) : (
						<div className="text-gray-400">{t('preview.schema.noDescription')}</div>
					)}

					{(() => {
						const hasOwnExamples = property.examples && property.examples.length > 0;
						const examples = hasOwnExamples ? property.examples : propDefinition?.examples;
						const isExamplesInherited = !hasOwnExamples && examples && examples.length > 0;
						if (!examples || examples.length === 0) return null;
						return (
							<div
								className={`mt-1 italic${isExamplesInherited ? ' text-blue-400' : ''}`}
								{...(isExamplesInherited ? { title: t('preview.schema.inheritedFromSemantic') } : {})}>
								{examples.length === 1 ? (
									<>{t('preview.schema.example')} <span>{formatExample(examples[0])}</span></>
								) : (
									<>{t('preview.schema.examples')} <span>{examples.map(formatExample).join(', ')}</span></>
								)}
							</div>
						);
					})()}

					{formatEnumValues(property.enum).length > 0 && (
						<ValuesLine
							text={t('preview.schema.enumValues', { value: formatEnumValues(property.enum).join(', ') })}
							details={enumDetails(property.enum)}
							className="mt-1" />
					)}
					<SynonymsLine synonyms={property.synonyms} className="mt-1" />

					<div className="mt-1 flex gap-x-1 items-center flex-wrap">
						{property.deprecated && (
							<span className={deprecatedPillClassName}>{t('preview.schema.deprecated')}</span>
						)}
						{property.primaryKey && (
							<span
								className="inline-flex items-center rounded-md bg-gray-50 px-1 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">
								{t('preview.schema.primaryKey')}{property.primaryKeyPosition && ` (${property.primaryKeyPosition})`}
							</span>
						)}
						{property.required && (
							<span
								className="inline-flex items-center rounded-md bg-gray-50 px-1 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">{t('preview.schema.required')}</span>
						)}
						{property.unique && (
							<span
								className="inline-flex items-center rounded-md bg-gray-50 px-1 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">{t('preview.schema.unique')}</span>
						)}
						{property.partitioned && (
							<span
								className="inline-flex items-center rounded-md bg-gray-50 px-1 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">
								{t('preview.schema.partitioned')}{property.partitionKeyPosition && ` (${property.partitionKeyPosition})`}
							</span>
						)}
						{property.authoritativeDefinitions && property.authoritativeDefinitions.length > 0 && (
							<AuthoritativeDefinitionsPreview definitions={property.authoritativeDefinitions} className='size-4' buttonRadius="rounded-md" />
						)}
						{property.classification && (
							<span
								className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-700/10">
								{property.classification.toLowerCase() !== 'public' && <LockClosedIcon className="w-3 h-3"/>}
								{property.classification}
							</span>
						)}
						{property.criticalDataElement && (
							<span
								className="inline-flex items-center rounded-md bg-red-50 px-1 py-1 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-700/10">
								{t('preview.schema.criticalDataElement')}
							</span>
						)}
						{property.semanticType && (
							<span className={pillClassName} title={t('preview.schema.semanticTypeLabel')}>
								{t('preview.schema.semanticType', { value: property.semanticType })}
							</span>
						)}
						{property.encryptedName && (
							<span
								className="inline-flex items-center rounded-md bg-purple-50 px-1 py-1 text-xs font-medium text-purple-700 ring-1 ring-inset ring-purple-700/10">
								{property.encryptedName}
							</span>
						)}
						{(property.transformLogic || property.transformDescription || property.transformSourceObjects?.length > 0) && (
							<Tooltip content={
								<div className="space-y-1">
									{Array.isArray(property.transformSourceObjects) && property.transformSourceObjects.length > 0 && (
										<div>
											<div className="text-gray-300 font-medium">{t('preview.schema.transformSourceObjects')}</div>
											<div>{property.transformSourceObjects.join(', ')}</div>
										</div>
									)}
									{property.transformLogic && (
										<div>
											<div className="text-gray-300 font-medium">{t('preview.schema.transformLogic')}</div>
											<div>{property.transformLogic}</div>
										</div>
									)}
									{property.transformDescription && (
										<div>
											<div className="text-gray-300 font-medium">{t('preview.schema.transformDescription')}</div>
											<div>{property.transformDescription}</div>
										</div>
									)}
								</div>
							}>
								<span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20 mr-1 mt-1">
									{t('preview.schema.transformation')}
								</span>
							</Tooltip>
						)}
						<CustomPropertiesPreview properties={property.customProperties} pillClassName="mr-1 mt-1" hiddenPropertyNames={hiddenNames} customPropertyConfigs={customPropertyConfigs}/>
            {property.tags && Array.isArray(property.tags) && <Tags tags={property.tags}/>}
						{Array.isArray(property.relationships) && property.relationships.map((relationship, rIdx) => (
							<RelationshipPill key={rIdx} relationship={relationship} />
						))}
						{property.quality && Array.isArray(property.quality) && property.quality.map((qualityCheck, qIdx) => (
							<QualityCheckPill key={qIdx} qualityCheck={qualityCheck} tableName={schemaName} columnName={propertyName} />
						))}
					</div>
				</td>
			</tr>
			{hasChildren && childProperties.map((childProp, index) =>
				<SchemaProperty
					key={`${schemaName}-${propertyName}-${childProp?.name || index}`}
					property={childProp}
					propertyName={childProp?.name}
					schemaName={schemaName}
					indent={indent + 1}
				/>
			)}
		</Fragment>
	);
};

SchemaProperty.displayName = 'SchemaProperty';

const SchemaTable = memo(({ schemaName, schema }) => {
	const { t } = useTranslation();
	const hiddenNames = useHiddenCustomPropertyNames('schema');
	const { customProperties: customPropertyConfigs } = useCustomization('schema');
	const { definitionData: schemaDefinition } = useInheritedDefinition(schema?.authoritativeDefinitions);
	return (
		<div className="mt-3 print:block">
			<div className="overflow-x-auto shadow ring-1 ring-black/5 sm:rounded-lg">
				<table className="min-w-full divide-y divide-gray-300 print:relative print:break-inside-auto">
					<thead className="bg-gray-50 print:table-header-group">
					<tr className="print:break-inside-avoid-page">
						<th scope="colgroup" colSpan="3"
								className="py-2 pl-4 pr-3 text-left font-semibold text-gray-900 sm:pl-6">
							{schema.businessName && schema.businessName !== schemaName && (
								<>
									<span>{schema.businessName}</span>
									{' '}
								</>
							)}
							<span className="font-mono font-medium">{schemaName}
								{schema.physicalName && (
									<Tooltip content={schema.physicalName}>
										<QuestionMarkCircleIcon className="size-3 ml-1 text-gray-400 hover:text-gray-500 cursor-pointer" />
									</Tooltip>
								)}
							</span>
							{' '}
							{schema.type && (
								<span
									className="inline-flex items-center rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">
										{schema.type}
									</span>
							)}
							{schema.physicalType && schema.physicalType !== schema.type && (
								<span
									className="inline-flex items-center rounded-md bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10"
									title={t('preview.schema.physicalType', { value: schema.physicalType })}>
										{schema.physicalType}
									</span>
							)}
							{schema.deprecated && (
								<span className={`${deprecatedPillClassName} ml-1 px-2`}>{t('preview.schema.deprecated')}</span>
							)}
							{/* The table's links, such as the asset it stands for, sit beside its name, where one looks for them. */}
							{Array.isArray(schema.authoritativeDefinitions) && schema.authoritativeDefinitions.length > 0 && (
								<span className="ml-1 inline-flex align-middle font-normal">
									<AuthoritativeDefinitionsPreview definitions={schema.authoritativeDefinitions} />
								</span>
							)}
							{schema.description ? (
								<div className="text-sm font-normal text-gray-500">{schema.description}</div>
							) : schemaDefinition?.description ? (
								<div className="text-sm font-normal text-blue-400" title={t('preview.schema.inheritedFromSemantic')}>{schemaDefinition.description}</div>
							) : (
								<div className="text-sm font-normal text-gray-400">{t('preview.schema.noDescription')}</div>
							)}
							{schema.dataGranularityDescription && (
								<div className="text-sm font-normal text-gray-500">{t('preview.schema.granularity', { value: schema.dataGranularityDescription })}</div>
							)}
							<SynonymsLine synonyms={schema.synonyms} className="text-sm font-normal text-gray-500" />
							<CustomPropertiesPreview properties={schema.customProperties} pillClassName="mr-1 mt-1" hiddenPropertyNames={hiddenNames} customPropertyConfigs={customPropertyConfigs}/>
              {schema && schema.tags && schema.tags.length > 0 && <Tags tags={schema.tags}/>}
							{Array.isArray(schema.relationships) && schema.relationships.length > 0 && (
								<div className="mt-1 font-normal flex flex-wrap items-center">
									{schema.relationships.map((relationship, idx) => (
										<RelationshipPill key={idx} relationship={relationship} showFrom />
									))}
								</div>
							)}
							<ContextDisclosure context={schema?.context} />
							{schema && schema.quality && schema.quality.length > 0 && (
								<div className="mt-2">
									{schema.quality.map((qualityCheck, idx) => (
										<QualityCheckPill key={idx} qualityCheck={qualityCheck} tableName={schemaName} />
									))}
								</div>
							)}
						</th>
					</tr>
					</thead>
					<tbody className="divide-y divide-gray-200 bg-white">
					{schema.properties && Array.isArray(schema.properties) && schema.properties.map((property) =>
						<SchemaProperty
							key={`${schemaName}-${property?.name}`}
							property={property}
							propertyName={property?.name}
							schemaName={schemaName}
							indent={0}
						/>
					)}
					</tbody>
				</table>
			</div>
		</div>
	);
}, (prevProps, nextProps) => (
	JSON.stringify(prevProps.schema) === JSON.stringify(nextProps.schema)
));

SchemaTable.displayName = 'SchemaTable';

// Main SchemaSection component
const SchemaSection = () => {
	const { t } = useTranslation();
	const schema = useEditorStore(useShallow(state => state.getValue('schema')));
	if (!schema || Object.keys(schema).length === 0) return null;

	return (
		<section id="schema">
			<div className="flex justify-between">
				<div className="px-4 sm:px-0">
					<h1 className="text-base font-semibold leading-6 text-gray-900">{t('preview.schema.heading')}</h1>
					<p className="text-sm text-gray-500">{t('preview.schema.description')}</p>
				</div>
			</div>

			{schema.map((schemaData) => (
				<SchemaTable
					key={schemaData?.name}
					schemaName={schemaData?.name}
					schema={schemaData}
				/>
			))}
		</section>
	);
}

SchemaSection.displayName = 'SchemaSection';

export default SchemaSection;
